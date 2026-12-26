import { selfRelayApi } from "@t3tools/client-runtime/self-relay";
import {
  AuthAccessWriteScope,
  AuthSettingsWriteScope,
  AuthStandardClientScopes,
  type EnvironmentId,
  type SelfRelayStatus,
} from "@t3tools/contracts";
import { setPairingTokenOnUrl } from "@t3tools/shared/remote";
import * as Option from "effect/Option";
import { T, useGT, Var } from "gt-react";
import {
  CheckIcon,
  CopyIcon,
  KeyRoundIcon,
  Link2Icon,
  RefreshCwIcon,
  RotateCwIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { ensureLocalApi } from "~/localApi";
import { authEnvironment } from "~/state/auth";
import { useEnvironmentScope, usePreparedConnection } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { QRCodeSvg } from "../ui/qr-code";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { SettingsRow, SettingsSection } from "./settingsLayout";

function buildSelfRelayPairingUrl(hostedAppUrl: string, publicUrl: string, token: string): string {
  const url = new URL("/pair", hostedAppUrl);
  url.searchParams.set("host", publicUrl);
  return setPairingTokenOnUrl(url, token).toString();
}

export function SelfRelaySettingsSection({
  environmentId,
  environmentLabel,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel?: string | undefined;
}) {
  const gt = useGT();
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const canRead = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canWriteAccess = useEnvironmentScope(environmentId, AuthAccessWriteScope);
  const canWrite = canRead && canWriteAccess;
  const createPairingCredential = useAtomCommand(authEnvironment.createPairingCredential, {
    reportFailure: false,
  });

  const [status, setStatus] = useState<SelfRelayStatus | null>(null);
  const [loadedEnvId, setLoadedEnvId] = useState<EnvironmentId | null>(null);
  const [busy, setBusy] = useState(false);
  const [relayUrlDraft, setRelayUrlDraft] = useState("");
  const [publicRelayUrlDraft, setPublicRelayUrlDraft] = useState("");
  const [tokenDraft, setTokenDraft] = useState("");
  const [clearToken, setClearToken] = useState(false);
  const [syncKeyDraft, setSyncKeyDraft] = useState("");
  const [clearSyncKey, setClearSyncKey] = useState(false);
  const [useSubdomainDraft, setUseSubdomainDraft] = useState(false);
  const [enabledDraft, setEnabledDraft] = useState(false);
  const [syncEnabledDraft, setSyncEnabledDraft] = useState(true);
  const [generatedSyncKey, setGeneratedSyncKey] = useState<string | null>(null);
  const [pairingLink, setPairingLink] = useState<string | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);

  const { copyToClipboard: copyPublicUrl, isCopied: copiedPublicUrl } = useCopyToClipboard();
  const { copyToClipboard: copySyncKey, isCopied: copiedSyncKey } = useCopyToClipboard();
  const { copyToClipboard: copySavedSyncKey, isCopied: copiedSavedSyncKey } = useCopyToClipboard();
  const { copyToClipboard: copyPairingLink, isCopied: copiedPairingLink } = useCopyToClipboard();

  const applyStatus = (next: SelfRelayStatus, resetDrafts: boolean) => {
    setStatus(next);
    if (resetDrafts) {
      setRelayUrlDraft(next.relayUrl);
      setPublicRelayUrlDraft(next.publicRelayUrl);
      setUseSubdomainDraft(next.useSubdomain);
      setEnabledDraft(next.enabled);
      setSyncEnabledDraft(next.companionSync.enabled || !next.companionSync.hasSyncKey);
      setTokenDraft("");
      setClearToken(false);
      setSyncKeyDraft("");
      setClearSyncKey(false);
    }
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Synchronize live relay and companion sync status from the connected host.
  useEffect(() => {
    if (!prepared || !canRead) return;
    const controller = new AbortController();
    void runEnvironmentRequest(selfRelayApi(prepared).status(), {
      signal: controller.signal,
    }).then(
      (loaded) => {
        setLoadedEnvId(environmentId);
        setStatus(loaded);
        setRelayUrlDraft(loaded.relayUrl);
        setPublicRelayUrlDraft(loaded.publicRelayUrl);
        setUseSubdomainDraft(loaded.useSubdomain);
        setEnabledDraft(loaded.enabled);
        setSyncEnabledDraft(loaded.companionSync.enabled || !loaded.companionSync.hasSyncKey);
        setTokenDraft("");
        setClearToken(false);
        setSyncKeyDraft("");
        setClearSyncKey(false);
      },
      () => {
        setLoadedEnvId(environmentId);
      },
    );
    return () => controller.abort();
  }, [prepared, canRead, environmentId]);

  const pollDelayMs =
    busy || status?.phase === "connecting" || status?.companionSync.phase === "syncing"
      ? 1_500
      : status?.companionSync.retrying
        ? 5_000
        : null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Follow host-side retries during a pending request and after it returns.
  useEffect(() => {
    if (!prepared || !canRead || pollDelayMs === null) return;
    const controller = new AbortController();
    const poll = () => {
      void runEnvironmentRequest(selfRelayApi(prepared).status(), {
        signal: controller.signal,
      })
        .then(
          (loaded) => {
            if (!controller.signal.aborted) setStatus(loaded);
          },
          () => undefined,
        )
        .finally(() => {
          if (!controller.signal.aborted) timer = window.setTimeout(poll, pollDelayMs);
        });
    };
    let timer = window.setTimeout(poll, pollDelayMs);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [prepared, canRead, pollDelayMs]);

  const loading = Boolean(prepared && canRead && loadedEnvId !== environmentId);

  if (!canRead) return null;

  const refreshStatus = () => {
    if (!prepared || busy) return;
    setBusy(true);
    void runEnvironmentRequest(selfRelayApi(prepared).status()).then(
      (loaded) => {
        setBusy(false);
        applyStatus(loaded, false);
      },
      () => {
        setBusy(false);
        toastManager.add({ type: "error", title: gt`Could not refresh relay status` });
      },
    );
  };

  const saveRelayConfig = () => {
    if (!prepared || !canWrite || busy) return;
    setBusy(true);
    void runEnvironmentRequest(
      selfRelayApi(prepared).configure({
        enabled: enabledDraft,
        relayUrl: relayUrlDraft.trim(),
        publicRelayUrl: publicRelayUrlDraft.trim(),
        ...(clearToken
          ? { accessToken: "" }
          : tokenDraft.trim()
            ? { accessToken: tokenDraft.trim() }
            : {}),
        useSubdomain: useSubdomainDraft,
        syncCompanion: syncEnabledDraft,
        ...(clearSyncKey
          ? { companionSyncKey: "" }
          : syncKeyDraft.trim()
            ? { companionSyncKey: syncKeyDraft.trim() }
            : {}),
      }),
    ).then(
      (updated) => {
        setBusy(false);
        applyStatus(updated, true);
        toastManager.add({ type: "success", title: gt`Relay settings saved` });
      },
      () => {
        setBusy(false);
        toastManager.add({
          type: "error",
          title: gt`Could not save relay settings`,
          description: gt`Check that the relay URL is a valid http(s) address.`,
        });
      },
    );
  };

  const syncErrorMessage = (sync: SelfRelayStatus["companionSync"]) => {
    if (sync.retrying) return gt`Cannot reach the relay vault. Sync will retry automatically.`;
    if (sync.lastError === "Could not reach relay vault.") return gt`Could not reach relay vault.`;
    return sync.lastError;
  };

  const triggerSyncNow = () => {
    if (!prepared || !canWrite || busy) return;
    setBusy(true);
    void runEnvironmentRequest(selfRelayApi(prepared).sync()).then(
      (updated) => {
        setBusy(false);
        applyStatus(updated, false);
        toastManager.add({
          type: updated.companionSync.phase === "error" ? "error" : "success",
          title:
            updated.companionSync.phase === "error"
              ? gt`Companion sync failed`
              : gt`Companion synced across hosts`,
          ...(updated.companionSync.lastError
            ? { description: syncErrorMessage(updated.companionSync) }
            : {}),
        });
      },
      () => {
        setBusy(false);
        toastManager.add({ type: "error", title: gt`Could not sync companion` });
      },
    );
  };

  const handleGenerateSyncKey = () => {
    if (!prepared || !canWrite || busy) return;
    setBusy(true);
    void runEnvironmentRequest(selfRelayApi(prepared).generateSyncKey()).then(
      (result) => {
        setBusy(false);
        setGeneratedSyncKey(result.syncKey);
        applyStatus(result.status, true);
        toastManager.add({
          type: "success",
          title: gt`Sync key generated`,
          description: gt`Copy this key and paste it into your other machines to sync companions.`,
        });
      },
      () => {
        setBusy(false);
        toastManager.add({ type: "error", title: gt`Could not generate sync key` });
      },
    );
  };

  const handleCopySavedSyncKey = () => {
    if (!prepared || !canWrite || busy || !status?.companionSync.hasSyncKey) return;
    setBusy(true);
    void runEnvironmentRequest(selfRelayApi(prepared).getSyncKey()).then(
      ({ syncKey }) => {
        setBusy(false);
        if (syncKey) copySavedSyncKey(syncKey);
      },
      () => {
        setBusy(false);
        toastManager.add({ type: "error", title: gt`Could not read saved sync key` });
      },
    );
  };

  const handleRotateRoute = () => {
    if (!prepared || !canWrite || busy) return;
    void ensureLocalApi()
      .dialogs.confirm(
        gt`Rotate this host's relay route ID? Devices paired with the previous relay URL will need the new URL.`,
        { variant: "destructive" },
      )
      .then((confirmed) => {
        if (!confirmed) return;
        setBusy(true);
        void runEnvironmentRequest(selfRelayApi(prepared).rotateRoute()).then(
          (updated) => {
            setBusy(false);
            applyStatus(updated, false);
            toastManager.add({ type: "success", title: gt`Relay route rotated` });
          },
          () => {
            setBusy(false);
            toastManager.add({ type: "error", title: gt`Could not rotate relay route` });
          },
        );
      });
  };

  const handleCreatePairingLink = () => {
    if (!status?.publicUrl || !status.hostedAppUrl || !canWrite || pairingBusy) return;
    const hostedAppUrl = status.hostedAppUrl;
    const publicUrl = status.publicUrl;
    setPairingBusy(true);
    void createPairingCredential({
      environmentId,
      input: {
        label: environmentLabel ? gt`${{ label: environmentLabel }} (Relay)` : gt`Relay`,
        scopes: [...AuthStandardClientScopes],
      },
    }).then((result) => {
      setPairingBusy(false);
      if (result._tag !== "Success") {
        toastManager.add({ type: "error", title: gt`Could not create relay pairing link` });
        return;
      }
      setPairingLink(buildSelfRelayPairingUrl(hostedAppUrl, publicUrl, result.value.credential));
    });
  };

  const phaseLabel =
    status?.phase === "connected"
      ? gt`Connected`
      : status?.phase === "connecting"
        ? gt`Connecting…`
        : status?.phase === "error"
          ? gt`Disconnected`
          : gt`Disabled`;

  const syncPhaseLabel =
    status?.companionSync.phase === "synced"
      ? gt`Synced`
      : status?.companionSync.phase === "syncing"
        ? gt`Syncing…`
        : status?.companionSync.phase === "error"
          ? gt`Sync error`
          : status?.companionSync.phase === "idle"
            ? gt`Ready`
            : gt`Off`;

  const statusDotClass =
    status?.phase === "connected"
      ? "bg-success"
      : status?.phase === "connecting"
        ? "bg-warning"
        : status?.phase === "error"
          ? "bg-destructive"
          : "bg-muted-foreground/40";

  return (
    <>
      <SettingsSection
        id="self-relay"
        title={gt`Self-hosted relay`}
        description={gt`Connect to this host remotely through your own relay server without Tailscale or third-party accounts. Run the lightweight nagic-relay container or \`nagic relay\` on a VPS to start one.`}
        headerAction={
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={`size-2 rounded-full ${statusDotClass}`} />
              <span>{loading ? <T>Loading…</T> : phaseLabel}</span>
            </span>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost-muted"
              aria-label={gt`Refresh relay status`}
              disabled={!prepared || busy}
              onClick={refreshStatus}
            >
              <RefreshCwIcon />
            </Button>
          </div>
        }
      >
        <SettingsRow
          title={gt`Enable relay tunnel`}
          description={gt`Keep an outbound tunnel open so web, desktop, and mobile clients can reach this host over HTTPS.`}
          control={
            <Switch
              checked={enabledDraft}
              disabled={!canWrite || busy}
              onCheckedChange={setEnabledDraft}
            />
          }
        />
        <div className="space-y-4 px-3 py-3 sm:px-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
              <span>
                <T>Relay server URL</T>
              </span>
              <Input
                size="sm"
                value={relayUrlDraft}
                placeholder="https://relay.example.com"
                disabled={!canWrite || busy}
                onChange={(event) => setRelayUrlDraft(event.target.value)}
              />
            </label>
            <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
              <span className="flex items-center justify-between gap-2">
                <span>
                  <T>Access token (optional)</T>
                </span>
                {status?.hasAccessToken && !clearToken ? (
                  <button
                    type="button"
                    className="cursor-pointer text-xs text-muted-foreground underline hover:text-foreground"
                    disabled={!canWrite || busy}
                    onClick={() => {
                      setClearToken(true);
                      setTokenDraft("");
                    }}
                  >
                    <T>Clear saved token</T>
                  </button>
                ) : null}
              </span>
              <Input
                size="sm"
                type="password"
                value={tokenDraft}
                placeholder={
                  status?.hasAccessToken && !clearToken
                    ? gt`Saved (leave blank to keep)`
                    : gt`Matches --token on your relay`
                }
                disabled={!canWrite || busy}
                onChange={(event) => {
                  setClearToken(false);
                  setTokenDraft(event.target.value);
                }}
              />
            </label>
          </div>

          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            <span>
              <T>Public CDN URL (optional)</T>
            </span>
            <Input
              size="sm"
              value={publicRelayUrlDraft}
              placeholder={gt`Leave blank to use Relay server URL`}
              disabled={!canWrite || busy}
              onChange={(event) => setPublicRelayUrlDraft(event.target.value)}
            />
            <span className="font-normal text-muted-foreground">
              <T>
                Set this if clients connect through a CDN domain while this host dials your origin
                VPS directly for uninterrupted tunnels.
              </T>
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-medium text-foreground">
                <T>Subdomain routing</T>
              </div>
              <p className="text-xs text-muted-foreground">
                <T>
                  Off uses a single domain with path prefixes (/r/rt-…). Turn on only if your relay
                  has wildcard DNS and TLS (*.relay.example.com).
                </T>
              </p>
            </div>
            <Switch
              checked={useSubdomainDraft}
              disabled={!canWrite || busy}
              onCheckedChange={setUseSubdomainDraft}
            />
          </div>

          {status?.lastError ? (
            <p className="text-xs text-destructive">{status.lastError}</p>
          ) : null}

          {status?.publicUrl ? (
            <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-muted-foreground">
                    <T>Public relay endpoint</T>
                  </div>
                  <div className="truncate font-mono text-xs text-foreground">
                    {status.publicUrl}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => copyPublicUrl(status.publicUrl!)}
                  >
                    {copiedPublicUrl ? <CheckIcon /> : <CopyIcon />}
                    {copiedPublicUrl ? <T>Copied</T> : <T>Copy URL</T>}
                  </Button>
                  {canWrite ? (
                    <>
                      <Button
                        type="button"
                        size="xs"
                        variant="default"
                        disabled={pairingBusy || status.phase !== "connected"}
                        onClick={handleCreatePairingLink}
                      >
                        {pairingBusy ? <Spinner aria-hidden /> : <Link2Icon />}
                        <T>Create pairing link</T>
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        disabled={busy}
                        onClick={handleRotateRoute}
                      >
                        <RotateCwIcon />
                        <T>Rotate route</T>
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-end border-t border-border/60 px-3 py-2.5 sm:px-4">
          <Button
            type="button"
            size="sm"
            disabled={!canWrite || busy || !prepared}
            onClick={saveRelayConfig}
          >
            {busy ? <Spinner aria-hidden /> : null}
            <T>Save relay settings</T>
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection
        id="companion-sync"
        title={gt`Cross-host companion sync`}
        description={gt`End-to-end encrypted sync for characters, custom portraits, and memories across all hosts sharing the same sync key on your relay.`}
        headerAction={
          <span className="text-xs text-muted-foreground">
            {syncPhaseLabel}
            {status?.companionSync.vaultId ? ` · ${status.companionSync.vaultId.slice(0, 12)}` : ""}
          </span>
        }
      >
        <SettingsRow
          title={gt`Sync companions across hosts`}
          description={gt`Automatically encrypt and reconcile profiles, portraits, and diary memories with your relay vault.`}
          control={
            <Switch
              checked={syncEnabledDraft}
              disabled={!canWrite || busy}
              onCheckedChange={setSyncEnabledDraft}
            />
          }
        />
        <div className="space-y-3 px-3 py-3 sm:px-4">
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            <span className="flex items-center justify-between gap-2">
              <span>
                <T>Shared sync key</T>
              </span>
              {status?.companionSync.hasSyncKey && !clearSyncKey ? (
                <button
                  type="button"
                  className="cursor-pointer text-xs text-muted-foreground underline hover:text-foreground"
                  disabled={!canWrite || busy}
                  onClick={() => {
                    setClearSyncKey(true);
                    setSyncKeyDraft("");
                  }}
                >
                  <T>Clear saved key</T>
                </button>
              ) : null}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 grow basis-56">
                <Input
                  size="sm"
                  type="password"
                  value={syncKeyDraft}
                  placeholder={
                    status?.companionSync.hasSyncKey && !clearSyncKey
                      ? gt`Saved (leave blank to keep)`
                      : gt`Paste a shared key or generate one`
                  }
                  disabled={!canWrite || busy}
                  onChange={(event) => {
                    setClearSyncKey(false);
                    setSyncKeyDraft(event.target.value);
                  }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {status?.companionSync.hasSyncKey && !clearSyncKey ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!canWrite || busy || !prepared}
                    onClick={handleCopySavedSyncKey}
                  >
                    {copiedSavedSyncKey ? <CheckIcon /> : <CopyIcon />}
                    {copiedSavedSyncKey ? <T>Copied</T> : <T>Copy saved key</T>}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!canWrite || busy || !prepared}
                  onClick={handleGenerateSyncKey}
                >
                  <KeyRoundIcon />
                  <T>Generate key</T>
                </Button>
              </div>
            </div>
          </label>

          {generatedSyncKey ? (
            <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
              <p className="text-xs font-medium text-foreground">
                <T>
                  Copy this sync key now and paste it on your other hosts. It is never sent to the
                  relay in plaintext.
                </T>
              </p>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-background px-2 py-1 font-mono text-xs text-foreground">
                  {generatedSyncKey}
                </code>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => copySyncKey(generatedSyncKey)}
                >
                  {copiedSyncKey ? <CheckIcon /> : <CopyIcon />}
                  {copiedSyncKey ? <T>Copied</T> : <T>Copy</T>}
                </Button>
              </div>
            </div>
          ) : null}

          {status?.companionSync.retrying && status.companionSync.phase === "syncing" ? (
            <p role="status" className="text-xs text-muted-foreground">
              <T>Connection interrupted. Retrying sync…</T>
            </p>
          ) : status?.companionSync.lastError ? (
            <p role="status" className="text-xs text-destructive">
              {syncErrorMessage(status.companionSync)}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs text-muted-foreground">
              {status?.companionSync.lastSyncedAt ? (
                <T>
                  Last synced{" "}
                  <Var>{new Date(status.companionSync.lastSyncedAt).toLocaleString()}</Var>
                </T>
              ) : (
                <T>Not synced yet.</T>
              )}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={
                  !canWrite ||
                  busy ||
                  !prepared ||
                  !status?.companionSync.enabled ||
                  status.companionSync.phase === "syncing"
                }
                onClick={triggerSyncNow}
              >
                <RefreshCwIcon />
                <T>Sync now</T>
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!canWrite || busy || !prepared}
                onClick={saveRelayConfig}
              >
                <T>Save</T>
              </Button>
            </div>
          </div>
        </div>
      </SettingsSection>

      <Dialog open={pairingLink !== null} onOpenChange={(open) => !open && setPairingLink(null)}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>
              <T>Relay pairing link</T>
            </DialogTitle>
            <DialogDescription>
              <T>
                Open this one-time link on another device or scan the QR code to pair through your
                self-hosted relay.
              </T>
            </DialogDescription>
          </DialogHeader>
          {pairingLink ? (
            <DialogPanel>
              <div className="space-y-4">
                <div className="flex justify-center rounded-xl bg-white p-4">
                  <QRCodeSvg value={pairingLink} size={184} />
                </div>
                <div className="rounded-lg border border-border/70 bg-muted/30 p-2.5 font-mono text-xs break-all text-foreground">
                  {pairingLink}
                </div>
              </div>
            </DialogPanel>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setPairingLink(null)}>
              <T>Close</T>
            </Button>
            {pairingLink ? (
              <Button type="button" onClick={() => copyPairingLink(pairingLink)}>
                {copiedPairingLink ? <CheckIcon /> : <CopyIcon />}
                {copiedPairingLink ? <T>Copied</T> : <T>Copy pairing link</T>}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
