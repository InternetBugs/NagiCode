import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useState, type ReactNode } from "react";
import { getPairingTokenFromUrl } from "@t3tools/shared/remote";

import { APP_DISPLAY_NAME, DESKTOP_DOWNLOAD_URL } from "~/branding";
import { connectPairing } from "../connection/onboarding";
import { isElectron } from "../env";
import { isBrowserExtensionPanel } from "../hostedPairing";
import { isLocalEnvironmentDisabled } from "../localEnvironment";
import { useAtomCommand } from "../state/use-atom-command";
import { InstallT3Commands } from "./InstallT3Commands";
import { Button } from "./ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./ui/empty";
import { Input } from "./ui/input";
import { SidebarInset } from "./ui/sidebar";
import { WorkspacePageHeader } from "./WorkspacePageHeader";

/** Home screen for the hosted app before any computer is added. */
export function HostedEmptyState() {
  if (isBrowserExtensionPanel()) return <BrowserPanelPairing />;
  const localEnvironmentOff = isLocalEnvironmentDisabled();

  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden bg-background">
        <WorkspacePageHeader electron={isElectron} className="border-b border-border">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-foreground md:text-muted-foreground/60">
              {APP_DISPLAY_NAME}
            </span>
          </div>
        </WorkspacePageHeader>

        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyTitle>
              {localEnvironmentOff ? <T>This computer is off</T> : <T>No computer connected</T>}
            </EmptyTitle>
            <EmptyDescription>
              {localEnvironmentOff ? (
                <T>Turn it back on, or connect a different computer.</T>
              ) : (
                <T>Your agents run on your computer. Start NagiCode there first.</T>
              )}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            {localEnvironmentOff ? (
              <Button render={<Link to="/settings/connections" />} size="sm">
                <T>Open Environments</T>
              </Button>
            ) : (
              <ol className="w-full space-y-4 text-left">
                <PairingSteps />
              </ol>
            )}
          </EmptyContent>
        </Empty>
      </div>
    </SidebarInset>
  );
}

function BrowserPanelPairing() {
  const gt = useGT();
  const pair = useAtomCommand(connectPairing, { reportFailure: false });
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "pending" | "failed">("idle");
  const pending = status === "pending";

  async function submit() {
    const value = code.trim();
    if (!value || pending) return;
    setStatus("pending");
    const pairingCode = URL.canParse(value) ? getPairingTokenFromUrl(new URL(value)) : value;
    if (!pairingCode) return setStatus("failed");
    const result = await pair({ host: window.location.origin, pairingCode });
    if (result._tag !== "Success") setStatus("failed");
  }

  return (
    <SidebarInset className="h-dvh overflow-y-auto scrollbar-gutter-both">
      <form
        className="m-auto flex w-full max-w-sm flex-col gap-3 p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h1 className="text-lg font-semibold tracking-tight">{gt`Pair with this environment`}</h1>
        <p className="text-sm text-muted-foreground">
          <T>
            Create a link on a machine: Settings → Sharing & access → Authorized clients → Create
            link, then paste its code here.
          </T>
        </p>
        <Input
          nativeInput
          type="password"
          autoComplete="one-time-code"
          aria-label={gt`Pairing code`}
          placeholder={gt`Paste a code`}
          value={code}
          disabled={pending}
          onChange={(event) => {
            setCode(event.currentTarget.value);
            setStatus("idle");
          }}
        />
        {status === "failed" ? (
          <p role="alert" className="text-sm text-destructive">
            {gt`Pairing failed`}
          </p>
        ) : null}
        <Button type="submit" disabled={pending || !code.trim()}>
          {pending ? gt`Pairing...` : gt`Continue`}
        </Button>
      </form>
    </SidebarInset>
  );
}

function PairingSteps() {
  return (
    <>
      <SetupStep number={1}>
        <RunOnComputer command="t3 pair" />
      </SetupStep>
      <SetupStep number={2}>
        <Button render={<Link to="/settings/connections" />} size="sm">
          <T>Add pairing link</T>
        </Button>
      </SetupStep>
    </>
  );
}

function SetupStep({
  number,
  children,
}: {
  readonly number: number;
  readonly children: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span className="w-2 shrink-0 pt-1 text-muted-foreground">{number}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}

function RunOnComputer({ command }: { readonly command: string }) {
  return (
    <>
      <p>
        <T>Run on your computer:</T>
      </p>
      <InstallT3Commands command={command} className="mt-2" />
      <a
        className="mt-2 inline-block text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
        href={DESKTOP_DOWNLOAD_URL}
        target="_blank"
        rel="noreferrer noopener"
      >
        <T>Or download the desktop app</T>
      </a>
    </>
  );
}
