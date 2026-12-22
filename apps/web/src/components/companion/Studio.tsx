import { companionApi } from "@t3tools/client-runtime/companion";
import type {
  CompanionArtwork,
  CompanionChannel,
  CompanionFeature,
  EnvironmentId,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { T, useGT, useMessages } from "gt-react";
import { ArrowLeftIcon, ImagePlusIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePreparedConnection } from "~/state/session";
import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Select, SelectTrigger, SelectValue, SelectPopup, SelectItem } from "../ui/select";
import { toastManager } from "../ui/toast";
import { Face } from "./Face";
import {
  actions,
  imageBlob,
  referenceImage,
  saveReference,
  savePortrait,
  usePortraits,
  type Action,
} from "./portraits";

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
  const [model, setModel] = useState(
    channel?.model ?? (feature === "portrait" ? "gpt-image-2.6-flare" : ""),
  );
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

function Generator({ api }: { api: Api }) {
  const gt = useGT();
  const m = useMessages();
  const { reference, images, ready } = usePortraits();
  const [references, setReferences] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState<CompanionArtwork["mode"]>("auto");
  const [busy, setBusy] = useState<CompanionArtwork["action"]>();
  const [failed, setFailed] = useState<CompanionArtwork["action"]>();
  const [preview, setPreview] = useState<Action>("idle");
  const controller = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Stop outstanding requests when the studio closes.
  useEffect(() => () => controller.current?.abort(), []);
  const generate = async (list: CompanionArtwork["action"][]) => {
    if (controller.current || !list.length) return;
    const job = new AbortController();
    controller.current = job;
    setFailed(undefined);
    let current = list[0]!;
    try {
      for (const action of list) {
        current = action;
        setBusy(action);
        const result = await runEnvironmentRequest(
          api.generate({
            action,
            description,
            references: action === "reference" ? references : reference ? [reference] : [],
            mode,
          }),
          { signal: job.signal },
        );
        job.signal.throwIfAborted();
        if (!result.data) {
          setFailed(action);
          toastManager.add({
            type: "error",
            title:
              result.format === "limited"
                ? gt`Rate limit reached`
                : result.format === "unauthorized"
                  ? gt`Check your API key and model permissions.`
                  : gt`Generation failed. Check support for image generation and editing.`,
          });
          return;
        }
        const file = imageBlob(result.data);
        if (action === "reference") {
          await saveReference(await referenceImage(file));
        } else {
          await savePortrait(action, file, result.format === "frames");
          setPreview(action);
        }
      }
    } catch {
      if (!job.signal.aborted) {
        setFailed(current);
        toastManager.add({ type: "error", title: gt`Could not generate artwork` });
      }
    } finally {
      controller.current = null;
      setBusy(undefined);
    }
  };
  const missing = (Object.keys(actions) as Action[]).filter((action) => !images[action]);
  const modes = { auto: gt`GIF with fallback`, frames: gt`Four frames`, static: gt`Still image` };
  return (
    <div className="grid gap-3 border-t pt-4 text-sm">
      <label className="grid gap-1">
        <T>Character description</T>
        <Textarea
          rows={3}
          value={description}
          maxLength={1500}
          onChange={(e) => setDescription(e.target.value)}
          disabled={!!busy}
        />
      </label>
      <label className="grid gap-1">
        <T>Up to three reference images</T>
        <Input
          type="file"
          multiple
          accept="image/png,image/webp,image/jpeg,image/gif"
          disabled={!!busy}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []).slice(0, 3);
            event.target.value = "";
            void Promise.all(files.map(referenceImage))
              .then(setReferences)
              .catch(() =>
                toastManager.add({ type: "error", title: gt`Could not load portraits` }),
              );
          }}
        />
      </label>
      <div className="flex gap-2">
        {references.map((url) => (
          <button
            type="button"
            key={url.slice(-120)}
            disabled={!!busy}
            onClick={() => setReferences(references.filter((item) => item !== url))}
            aria-label={gt`Remove reference`}
            className="relative"
          >
            <img alt="" className="size-16 rounded-lg object-contain" src={url} />
            <XIcon className="absolute end-0 top-0 size-4" />
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        <T>
          Generating sends your description and reference images to the selected image service. Each
          action may incur a charge.
        </T>
      </p>
      <Button
        disabled={!ready || !!busy || (!description.trim() && !references.length)}
        variant="outline"
        onClick={() => void generate(["reference"])}
      >
        <ImagePlusIcon />
        <T>Generate standard portrait</T>
      </Button>
      {reference && (
        <>
          <img
            className="mx-auto size-36 rounded-xl object-contain"
            src={reference}
            alt={gt`Standard portrait`}
          />
          <Button
            size="sm"
            variant="ghost"
            disabled={!!busy}
            onClick={() =>
              void saveReference("").catch(() =>
                toastManager.add({ type: "error", title: gt`Could not save portrait settings` }),
              )
            }
          >
            <T>Remove reference</T>
          </Button>
          <Select
            value={mode}
            items={modes}
            onValueChange={(value) => {
              if (value) setMode(value);
            }}
            disabled={!!busy}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {(Object.keys(modes) as (keyof typeof modes)[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {modes[key]}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <Button
            disabled={!!busy || !missing.length}
            onClick={() => void generate(missing)}
          >{gt`Generate missing actions (${{ count: missing.length }})`}</Button>
          <div className="flex flex-wrap gap-1">
            {(Object.keys(actions) as Action[]).map((key) => (
              <Button
                key={key}
                size="xs"
                variant={preview === key ? "secondary" : "outline"}
                onClick={() => setPreview(key)}
              >
                {images[key] ? "✓ " : ""}
                {m(actions[key])}
              </Button>
            ))}
          </div>
          {images[preview] && (
            <div className="flex justify-center">
              <Face action={preview} name="" full animate size={144} />
            </div>
          )}
          <Button
            variant="outline"
            disabled={!!busy}
            onClick={() => void generate([preview])}
          >{gt`Generate ${{ pose: m(actions[preview]) }}`}</Button>
        </>
      )}
      {busy && (
        <Button variant="secondary" onClick={() => controller.current?.abort()}>
          <T>Cancel</T> · {busy === "reference" ? <T>Standard portrait</T> : m(actions[busy])}
        </Button>
      )}
      {failed && !busy && (
        <Button onClick={() => void generate([failed])}>
          <T>Retry</T>
        </Button>
      )}
    </div>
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
  const [feature, setFeature] = useState<CompanionFeature>("portrait");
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
    portrait: gt`Portrait generation`,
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
        <>
          <ChannelForm
            key={feature + (channel?.baseUrl ?? "")}
            channel={channel}
            feature={feature}
            api={companionApi(prepared)}
            save={setChannels}
          />
          {feature === "portrait" && channel && <Generator api={companionApi(prepared)} />}
        </>
      )}
    </div>
  );
}
