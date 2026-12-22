import { T, useGT, useMessages } from "gt-react";
import { ArrowLeftIcon, FilmIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { Face } from "./Face";
import {
  actions,
  portraitSizes,
  usePortraits,
  saveDisplay,
  savePortrait,
  type Action,
  type Display,
} from "./portraits";

export function AppearanceEditor({ back }: { back: () => void }) {
  const { images, display, ready } = usePortraits();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Action>("idle");
  const upload = useRef<HTMLInputElement>(null);
  const actionRef = useRef<Action>("idle");
  const gt = useGT();
  const m = useMessages();
  const options = [
    ["avatar", gt`Message avatar`],
    ["floating", gt`Full portrait in chat`],
    ["panel", gt`Profile panel`],
    ["docked", gt`Open details beside the chat on wide screens`],
  ] as const;

  const defaultSaveError = gt`Could not save portrait settings`;
  const update = async (task: Promise<void>, error?: string) => {
    setBusy(true);
    await task.catch(() => {
      toastManager.add({ type: "error", title: error ?? defaultSaveError });
    });
    setBusy(false);
  };
  const change = (next: Partial<Display>) => void update(saveDisplay({ ...display, ...next }));
  return (
    <div className="space-y-4">
      <Button size="sm" variant="ghost" onClick={back}>
        <ArrowLeftIcon />
        <T>Profile</T>
      </Button>
      <div className="sticky top-0 z-1 flex flex-wrap items-center justify-center gap-3 rounded-2xl border bg-background p-3 shadow-sm">
        <Face action={preview} name="" size={88} animate full />
        <div className="grid min-w-0 justify-items-start gap-2">
          <span className="text-sm font-medium">{m(actions[preview])}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={!ready || busy}
            onClick={() => {
              actionRef.current = preview;
              upload.current?.click();
            }}
          >
            <UploadIcon />
            <T>Upload video or image</T>
          </Button>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        <T>
          Select an action below. MP4 and WebM videos loop silently on this device. GIF, WebP, PNG
          and JPEG images up to 16 MB are also supported. A custom idle portrait covers missing
          actions.
        </T>
      </p>
      <input
        ref={upload}
        type="file"
        hidden
        accept=".mp4,.webm,video/mp4,video/webm,image/gif,image/png,image/jpeg,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file)
            void update(
              savePortrait(actionRef.current, file),
              gt`Could not save this file. Check the format and available storage.`,
            );
        }}
      />
      <div className="grid grid-cols-2 gap-2 @min-[22rem]:grid-cols-3">
        {(Object.keys(actions) as Action[]).map((action) => {
          const image = images[action];
          return (
            <div
              key={action}
              className="relative flex flex-col items-center rounded-xl border border-border bg-muted/30"
            >
              <button
                type="button"
                disabled={!ready || busy}
                aria-pressed={action === preview}
                className="flex w-full scroll-mt-32 cursor-pointer flex-col items-center gap-2 rounded-xl p-3 text-xs hover:text-primary aria-pressed:bg-primary/5 aria-pressed:ring-1 aria-pressed:ring-primary aria-pressed:ring-inset"
                onClick={() => setPreview(action)}
              >
                <Face action={action} name="" size={64} />
                {m(actions[action])}
              </button>
              {image?.video && (
                <FilmIcon className="pointer-events-none absolute start-2 top-2 size-3.5 text-muted-foreground" />
              )}
              {image && (
                <div className="absolute end-1 top-1">
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={gt`Remove portrait`}
                    disabled={busy}
                    onClick={() => void update(savePortrait(action, null))}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {options.map(([key, label]) => (
        <label key={key} className="flex items-center justify-between text-sm">
          {label}
          <Switch
            disabled={!ready || busy}
            checked={display[key]}
            onCheckedChange={(value) => change({ [key]: value })}
          />
        </label>
      ))}
      <div className="flex items-center justify-between gap-2 text-sm">
        <T>Portrait size</T>
        <div className="flex gap-1">
          {portraitSizes.map((size) => (
            <Button
              key={size}
              size="sm"
              variant={size === display.size ? "secondary" : "outline"}
              aria-pressed={display.size === size}
              disabled={!ready || busy}
              onClick={() => change({ size })}
            >
              {size}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
