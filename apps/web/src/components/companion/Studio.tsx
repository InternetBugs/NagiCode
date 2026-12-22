import { companionApi } from "@t3tools/client-runtime/companion";
import type { CompanionChannel, CompanionFeature, EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { T, useGT } from "gt-react";
import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { usePreparedConnection } from "~/state/session";
import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";

type Api = ReturnType<typeof companionApi>;
type ChannelList = ReadonlyArray<CompanionChannel>;
function ChannelForm({
  channel,
  feature,
  save,
  api,
}: {
  channel?: CompanionChannel | undefined;
  feature: CompanionFeature;
  save: (channels: ChannelList) => void;
  api: Api;
}) {
  const gt = useGT();
  const [url, setUrl] = useState(channel?.baseUrl ?? "https://api.openai.com/v1");
  const [model, setModel] = useState(channel?.model ?? "");
  const [secret, setSecret] = useState("");
  const [pending, setPending] = useState(false);
  const configure = async (remove: boolean) => {
    setPending(true);
    try {
      const next = await runEnvironmentRequest(
        api.configure({
          feature,
          baseUrl: url.trim(),
          model: model.trim(),
          remove,
          ...(secret.trim() ? { key: Redacted.make(secret.trim()) } : {}),
        }),
      );
      setSecret("");
      save(next);
      toastManager.add({
        type: "success",
        title: remove ? gt`Channel removed` : gt`Channel saved`,
      });
    } catch {
      toastManager.add({ type: "error", title: gt`Check the endpoint, model and API key.` });
    } finally {
      setPending(false);
    }
  };
  return (
    <form
      className="grid gap-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        void configure(false);
      }}
    >
      <label className="grid gap-1">
        <T>OpenAI-compatible base URL</T>
        <Input
          type="url"
          required
          maxLength={512}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <label className="grid gap-1">
        <T>Model</T>
        <Input required value={model} maxLength={150} onChange={(e) => setModel(e.target.value)} />
      </label>
      <label className="grid gap-1">
        <T>API key</T>
        <Input
          type="password"
          autoComplete="new-password"
          value={secret}
          maxLength={4096}
          required={channel?.baseUrl !== url.trim()}
          placeholder={channel?.baseUrl === url.trim() ? gt`Saved on server` : ""}
          onChange={(e) => setSecret(e.target.value)}
        />
      </label>
      <div className="flex justify-end gap-2">
        {channel && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => void configure(true)}
          >
            <T>Remove channel</T>
          </Button>
        )}
        <Button size="sm" type="submit" disabled={pending}>
          <T>Save channel</T>
        </Button>
      </div>
    </form>
  );
}

export function Studio({
  environmentId,
  back,
}: {
  environmentId: EnvironmentId;
  back: () => void;
}) {
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const gt = useGT();
  const [feature, setFeature] = useState<CompanionFeature>("memory");
  const [channels, setChannels] = useState<ChannelList>();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Fetch key presence and model names from the selected host.
  useEffect(() => {
    if (!prepared) return;
    const abort = new AbortController();
    void runEnvironmentRequest(companionApi(prepared).channels(), { signal: abort.signal })
      .then(setChannels)
      .catch(() => {
        if (!abort.signal.aborted)
          toastManager.add({ type: "error", title: gt`Could not load channels` });
      });
    return () => abort.abort();
  }, [prepared, gt]);
  const channel = channels?.find((item) => item.feature === feature);
  const choices = {
    memory: gt`Memory and diary`,
    embedding: gt`Semantic search`,
  };
  return (
    <div className="grid gap-4">
      <Button size="sm" variant="ghost" onClick={back}>
        <ArrowLeftIcon />
        <T>Profile</T>
      </Button>
      <div className="flex flex-wrap gap-1">
        {(Object.keys(choices) as CompanionFeature[]).map((item) => (
          <Button
            size="sm"
            key={item}
            variant={feature === item ? "secondary" : "ghost"}
            onClick={() => setFeature(item)}
          >
            {choices[item]}
          </Button>
        ))}
      </div>
      {prepared && channels && (
        <ChannelForm
          key={feature + (channel?.baseUrl ?? "")}
          channel={channel}
          feature={feature}
          api={companionApi(prepared)}
          save={setChannels}
        />
      )}
    </div>
  );
}
