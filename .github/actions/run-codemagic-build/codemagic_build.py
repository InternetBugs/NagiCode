#!/usr/bin/env python3
"""Trigger a Codemagic workflow, wait for completion, cancel on abort, and download artifacts."""

from __future__ import annotations

import fnmatch
import hashlib
import json
import os
import signal
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

API_BASE = "https://codemagic.io"
TRUSTED_API_HOSTS = {"codemagic.io", "api.codemagic.io"}
TERMINAL_STATUSES = {"finished", "failed", "canceled", "timeout"}


class SameOriginAuthRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Strip x-auth-token before following redirects to external artifact storage."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        redirected = super().redirect_request(req, fp, code, msg, headers, newurl)
        if redirected is None:
            return None
        new_host = urllib.parse.urlsplit(newurl).netloc
        if new_host not in TRUSTED_API_HOSTS:
            for key in list(redirected.headers.keys()):
                if key.lower() == "x-auth-token":
                    del redirected.headers[key]
            for key in list(redirected.unredirected_hdrs.keys()):
                if key.lower() == "x-auth-token":
                    del redirected.unredirected_hdrs[key]
        return redirected


OPENER = urllib.request.build_opener(SameOriginAuthRedirectHandler())


def append_kv_file(path_env: str, key: str, value: str) -> None:
    target = os.environ.get(path_env)
    if not target:
        return
    with open(target, "a", encoding="utf-8") as handle:
        handle.write(f"{key}={value}\n")


def append_summary(markdown: str) -> None:
    target = os.environ.get("GITHUB_STEP_SUMMARY")
    if not target:
        return
    with open(target, "a", encoding="utf-8") as handle:
        handle.write(markdown)


def api_request(
    method: str,
    url: str,
    token: str,
    payload: dict[str, Any] | None = None,
    timeout: int = 30,
) -> tuple[int, bytes]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"x-auth-token": token}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with OPENER.open(req, timeout=timeout) as resp:
        return resp.status, resp.read()


def cancel_build(build_id: str, token: str) -> None:
    url = f"{API_BASE}/api/v3/builds/{urllib.parse.quote(build_id, safe='')}/cancel"
    try:
        status, _ = api_request("POST", url, token, timeout=20)
        print(f"Requested Codemagic cancel for build {build_id} (HTTP {status}).", flush=True)
    except urllib.error.HTTPError as exc:
        if exc.code == 409:
            print(f"Codemagic build {build_id} already finished before cancel.", flush=True)
            return
        print(f"Warning: failed to cancel Codemagic build {build_id}: HTTP {exc.code}", flush=True)
    except Exception as exc:
        print(f"Warning: failed to cancel Codemagic build {build_id}: {exc}", flush=True)


def parse_patterns(raw: str) -> list[str]:
    return [item.strip() for item in raw.split(",") if item.strip()]


def matches_any(name: str, patterns: list[str]) -> bool:
    return any(fnmatch.fnmatch(name, pattern) for pattern in patterns)


def download_artifact(item: dict[str, Any], out_dir: Path, token: str) -> Path:
    url = item.get("url")
    raw_name = item.get("name") or ""
    if not isinstance(url, str) or not url:
        raise RuntimeError(f"Artifact entry missing download url: {item!r}")
    basename = Path(raw_name).name if raw_name else Path(urllib.parse.urlsplit(url).path).name
    if not basename:
        raise RuntimeError(f"Could not determine artifact filename from {item!r}")

    dest = out_dir / basename
    tmp = out_dir / f".{basename}.part"
    req = urllib.request.Request(url, headers={"x-auth-token": token}, method="GET")
    md5_hash = hashlib.md5()
    total = 0

    try:
        with OPENER.open(req, timeout=300) as resp, open(tmp, "wb") as handle:
            while True:
                chunk = resp.read(1024 * 1024)
                if not chunk:
                    break
                handle.write(chunk)
                md5_hash.update(chunk)
                total += len(chunk)
    except Exception:
        if tmp.exists():
            tmp.unlink()
        raise

    if total == 0:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(f"Downloaded empty artifact: {basename}")

    expected_md5 = item.get("md5")
    if isinstance(expected_md5, str) and expected_md5 and md5_hash.hexdigest() != expected_md5:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(
            f"MD5 mismatch for {basename}: expected {expected_md5}, got {md5_hash.hexdigest()}"
        )

    tmp.replace(dest)
    print(f"Downloaded {basename} ({total} bytes).", flush=True)
    return dest


def run_cancel_mode() -> int:
    token = os.environ.get("CODEMAGIC_API_TOKEN", "").strip()
    build_id = os.environ.get("CODEMAGIC_BUILD_ID", "").strip()
    if not token or not build_id:
        return 0
    cancel_build(build_id, token)
    return 0


def run_build_mode() -> int:
    token = os.environ.get("CODEMAGIC_API_TOKEN", "").strip()
    app_id = os.environ.get("CODEMAGIC_APP_ID", "").strip()
    workflow_id = os.environ.get("CM_WORKFLOW_ID", "").strip()
    ref_type = os.environ.get("CM_REF_TYPE", "branch").strip()
    ref_name = os.environ.get("CM_REF_NAME", "").strip()
    instance_type = os.environ.get("CM_INSTANCE_TYPE", "").strip()
    variables_raw = os.environ.get("CM_VARIABLES_JSON", "{}").strip() or "{}"
    poll_interval = max(5, int(os.environ.get("CM_POLL_INTERVAL", "20")))
    timeout_minutes = max(1, int(os.environ.get("CM_TIMEOUT_MINUTES", "95")))
    artifact_patterns = parse_patterns(os.environ.get("CM_ARTIFACT_PATTERNS", "*"))
    exclude_patterns = parse_patterns(os.environ.get("CM_EXCLUDE_PATTERNS", ""))
    required_patterns = parse_patterns(os.environ.get("CM_REQUIRED_PATTERNS", ""))
    output_dir = Path(os.environ.get("CM_OUTPUT_DIR", "codemagic-artifacts"))

    missing = [
        name
        for name, value in (
            ("CODEMAGIC_API_TOKEN", token),
            ("CODEMAGIC_APP_ID", app_id),
        )
        if not value
    ]
    if missing:
        print(
            f"::error::Missing required GitHub secret(s): {', '.join(missing)}. "
            "Add them in repository Settings -> Secrets and variables -> Actions.",
            file=sys.stderr,
        )
        return 1

    if not workflow_id or not ref_name:
        print("::error::workflow-id and ref-name are required.", file=sys.stderr)
        return 1
    if ref_type not in {"branch", "tag"}:
        print(f"::error::Unsupported ref-type '{ref_type}' (expected branch or tag).", file=sys.stderr)
        return 1

    variables = json.loads(variables_raw)
    if not isinstance(variables, dict):
        print("::error::variables-json must decode to a JSON object.", file=sys.stderr)
        return 1

    payload: dict[str, Any] = {
        "workflow_id": workflow_id,
        ref_type: ref_name,
    }
    if instance_type:
        payload["instance_type"] = instance_type
    if variables:
        payload["environment"] = {"variables": {str(k): str(v) for k, v in variables.items()}}

    trigger_url = f"{API_BASE}/api/v3/apps/{urllib.parse.quote(app_id, safe='')}/builds"
    print(f"Triggering Codemagic workflow '{workflow_id}' on {ref_type} '{ref_name}'...", flush=True)
    try:
        status, body = api_request("POST", trigger_url, token, payload=payload)
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:1000]
        print(f"::error::Codemagic trigger failed (HTTP {exc.code}): {detail}", file=sys.stderr)
        return 1

    decoded = json.loads(body.decode("utf-8"))
    build_id = (decoded.get("data") or {}).get("id") or decoded.get("buildId")
    if not isinstance(build_id, str) or not build_id:
        print(f"::error::Unexpected Codemagic trigger response (HTTP {status}): {decoded}", file=sys.stderr)
        return 1

    build_url = f"https://codemagic.io/app/{app_id}/build/{build_id}"
    append_kv_file("GITHUB_OUTPUT", "build_id", build_id)
    append_kv_file("GITHUB_OUTPUT", "build_url", build_url)
    append_kv_file("GITHUB_ENV", "CODEMAGIC_BUILD_ID", build_id)
    print(f"Started Codemagic build {build_id}: {build_url}", flush=True)

    finished = False

    def handle_signal(signum: int, _frame: Any) -> None:
        if not finished:
            print(f"Received signal {signum}; cancelling Codemagic build {build_id}.", flush=True)
            cancel_build(build_id, token)
        raise SystemExit(143 if signum == signal.SIGTERM else 130)

    signal.signal(signal.SIGTERM, handle_signal)
    signal.signal(signal.SIGINT, handle_signal)

    poll_url = f"{API_BASE}/api/v3/builds/{urllib.parse.quote(build_id, safe='')}"
    started_at = time.monotonic()
    deadline = started_at + timeout_minutes * 60
    last_status = ""
    not_found_count = 0
    transient_errors = 0
    final_data: dict[str, Any] = {}

    while True:
        if time.monotonic() >= deadline:
            print(f"::error::Timed out waiting for Codemagic build {build_id}; cancelling.", file=sys.stderr)
            cancel_build(build_id, token)
            append_summary(f"### Codemagic build\n- Status: `timeout`\n- Build: [{build_id}]({build_url})\n")
            return 1

        try:
            _, poll_body = api_request("GET", poll_url, token)
            poll_decoded = json.loads(poll_body.decode("utf-8"))
            transient_errors = 0
            not_found_count = 0
        except urllib.error.HTTPError as exc:
            # Codemagic can return 404 briefly right after 202 Accepted.
            if exc.code == 404 and not_found_count < 6:
                not_found_count += 1
                time.sleep(poll_interval)
                continue
            if exc.code >= 500 and transient_errors < 5:
                transient_errors += 1
                print(f"Transient HTTP {exc.code} while polling; retrying...", flush=True)
                time.sleep(poll_interval)
                continue
            detail = exc.read().decode("utf-8", errors="replace")[:500]
            print(f"::error::Failed to poll Codemagic build {build_id} (HTTP {exc.code}): {detail}", file=sys.stderr)
            return 1
        except (urllib.error.URLError, json.JSONDecodeError, UnicodeDecodeError) as exc:
            if transient_errors < 5:
                transient_errors += 1
                print(f"Transient poll error ({exc}); retrying...", flush=True)
                time.sleep(poll_interval)
                continue
            print(f"::error::Repeated errors while polling Codemagic build {build_id}: {exc}", file=sys.stderr)
            return 1

        data = poll_decoded.get("data") if isinstance(poll_decoded.get("data"), dict) else poll_decoded
        cur_status = str(data.get("status") or "unknown")
        elapsed_s = int(time.monotonic() - started_at)
        if cur_status != last_status:
            print(f"[{elapsed_s // 60}m{elapsed_s % 60:02d}s] Status: {cur_status}", flush=True)
            last_status = cur_status
        if cur_status in TERMINAL_STATUSES:
            finished = True
            final_data = data
            break
        time.sleep(poll_interval)

    elapsed_s = int(time.monotonic() - started_at)
    if last_status != "finished":
        append_summary(
            f"### Codemagic build\n"
            f"- Workflow: `{workflow_id}`\n"
            f"- Status: `{last_status}`\n"
            f"- Elapsed: `{elapsed_s // 60}m{elapsed_s % 60:02d}s`\n"
            f"- Build: [{build_id}]({build_url})\n"
        )
        print(f"::error::Codemagic build {build_id} ended with status '{last_status}': {build_url}", file=sys.stderr)
        return 1

    raw_artifacts = final_data.get("artefacts") or final_data.get("artifacts") or []
    selected = []
    for item in raw_artifacts:
        if not isinstance(item, dict):
            continue
        name = Path(str(item.get("name") or "")).name
        if not name:
            continue
        if exclude_patterns and matches_any(name, exclude_patterns):
            continue
        if matches_any(name, artifact_patterns):
            selected.append(item)

    output_dir.mkdir(parents=True, exist_ok=True)
    downloaded: list[Path] = []
    for item in selected:
        downloaded.append(download_artifact(item, output_dir, token))

    downloaded_names = [path.name for path in downloaded]
    if not downloaded_names:
        available = [str(item.get("name")) for item in raw_artifacts if isinstance(item, dict)]
        print(
            f"::error::No Codemagic artifacts matched {artifact_patterns}. Available: {available}",
            file=sys.stderr,
        )
        return 1
    if required_patterns and not any(matches_any(name, required_patterns) for name in downloaded_names):
        print(
            f"::error::Downloaded artifacts {downloaded_names} did not include required pattern(s) {required_patterns}.",
            file=sys.stderr,
        )
        return 1

    files_md = "\n".join(f"  - `{name}`" for name in downloaded_names)
    append_summary(
        f"### Codemagic build\n"
        f"- Workflow: `{workflow_id}`\n"
        f"- Status: `finished`\n"
        f"- Elapsed: `{elapsed_s // 60}m{elapsed_s % 60:02d}s`\n"
        f"- Build: [{build_id}]({build_url})\n"
        f"- Downloaded artifacts:\n{files_md}\n"
    )
    return 0


def main() -> int:
    if len(sys.argv) > 1 and sys.argv[1] == "--cancel":
        return run_cancel_mode()
    return run_build_mode()


if __name__ == "__main__":
    raise SystemExit(main())
