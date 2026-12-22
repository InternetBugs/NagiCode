# Product usage data and diagnostics

T3 Code can send lightweight product usage events and relay connection traces to keep the app reliable and fast. These services are disabled by default and require explicit opt-in. Prompts, responses, file contents, and credentials are never included (unless you explicitly approve an [agent feedback](#agent-feedback) card with conversation text attached).

## Product usage events

When enabled, the server sends usage events to `ingest.t3.codes` under a hashed random install ID. Events include provider, catalog model name (non-catalog models report as custom), reasoning effort, permission mode, turn/request outcome, duration, release channel, and token counts.

## Control telemetry

- **Server / CLI**: Set `T3CODE_TELEMETRY_ENABLED=true` before starting to enable telemetry. Set it to `false`, or set `DO_NOT_TRACK=1`, to keep it disabled (`DO_NOT_TRACK=1` takes precedence).
- **Desktop app**: Export `T3CODE_TELEMETRY_ENABLED=true` to enable telemetry, or set it to `false` or `DO_NOT_TRACK=1` in your shell profile (macOS/Linux) or user environment variables (Windows) and restart.
- **Managed policy**: Administrators can set `"telemetry": false` in [managed policy](./managed-policy.md#other-capabilities) for servers and desktop apps.
- **Mobile app**: **Send crash reports** and **Send connection traces** default to off. You can enable them separately in **Settings → About T3 Code → Diagnostics** when available.

## Relay connection diagnostics

When enabled, T3 Connect sends connection timings, request paths, environment/thread IDs, and error types (no addresses, logs, or stack frames) to Axiom. The server and desktop app also honor `T3CODE_OTEL_SDK_DISABLED` and `OTEL_SDK_DISABLED`.

## Agent feedback

Agents can report T3 Code bugs or missing capabilities. Reports stay local while telemetry is off. Configure feedback in **Settings → Labs → Agent feedback**.

- **Off** (default): Feedback tools and `t3 feedback` are disabled.
- **When I ask**: Agents submit a report only when you ask, shown as an interactive approval card before anything leaves your machine.
- **Automatic**: Also sends minimal automated reports (problem kind + tool/command name only—no text or conversation) when an agent hits a T3 tool failure; enables `t3 feedback` CLI reporting (up to 10/hour).

Approval cards show exact payloads (expected/actual/workaround, turn outline with no text, and optional **Include the conversation** up to 16 KB). File paths, usernames, hostnames, git remotes, and secret-like strings are scrubbed before saving, and reports use one-off random IDs. Inspect local reports with `t3 feedback list [--json]`.

## Agent activity for mobile notifications

**Settings → Sharing & access → Publish agent activity** sends project/thread titles, model names, and turn status to the T3 Connect relay for [mobile notifications and live activities](./mobile-notifications.md). This is independent of telemetry—turn it off directly on the host if you don't want it.

## Export diagnostics to your own OpenTelemetry receiver

Open **Settings → Maintenance → Diagnostics** (per environment) and enter OTLP HTTP endpoints (e.g. `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to verify connectivity.

`T3CODE_OTLP_*_URL` and standard `OTEL_EXPORTER_OTLP_*` env vars override saved settings (use `T3CODE_OTLP_HEADERS` / `T3CODE_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents for auth and protobuf). Saved endpoints are sent without headers (neither `T3CODE_OTLP_HEADERS` nor `OTEL_EXPORTER_OTLP_*HEADERS`). For a collector that needs auth headers, set its endpoint with `T3CODE_OTLP_*_URL` plus `T3CODE_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.
