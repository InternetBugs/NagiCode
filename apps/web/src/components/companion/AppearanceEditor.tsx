import { T, useGT, useMessages } from "gt-react";
import { ArrowLeftIcon, Trash2Icon } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { Face } from "./Face";
import {
  actions,
  usePortraits,
  saveDisplay,
  savePortrait,
  type Action,
  type Display,
} from "./portraits";

export function AppearanceEditor({ back }: { back: () => void }) {
  const { images, display, ready } = usePortraits();
  const [busy, setBusy] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const actionRef = useRef<Action>("idle");
  const gt = useGT();
  const m = useMessages();
  const options = [
    ["avatar", gt`Message avatar`],
    ["composer", gt`Above the composer`],
    ["sidebar", gt`Sidebar`],
    ["panel", gt`Profile panel`],
    ["docked", gt`Keep the panel open on wide screens`],
    ["left", gt`Align left`],
  ] as const;

  const update = async (task: Promise<void>) => {
    setBusy(true);
    try {
      await task;
    } catch {
      toastManager.add({ type: "error", title: gt`Could not save portrait settings` });
    } finally {
      setBusy(false);
    }
  };
  const change = (next: Partial<Display>) => void update(saveDisplay({ ...display, ...next }));
  return (
    <div className="space-y-4">
      <Button size="sm" variant="ghost" onClick={back}>
        <ArrowLeftIcon />
        <T>Profile</T>
      </Button>
      {options.map(([key, label]) => (
        <label key={key} className="flex items-center justify-between text-sm">
          {label}
          <Switch
            disabled={!ready || busy}
            checked={display[key]}
            onCheckedChange={(value) =>
              change(key === "docked" ? { docked: value, hidden: false } : { [key]: value })
            }
          />
        </label>
      ))}
      <div className="flex items-center justify-between gap-2 text-sm">
        <T>Portrait size</T>
        <div className="flex gap-1">
          {[60, 94, 128].map((size) => (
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
      <p className="text-xs leading-relaxed text-muted-foreground">
        <T>
          Select an expression to replace it on this device. A custom idle portrait also covers
          missing actions. GIF, WebP, PNG or JPEG up to 16 MB.
        </T>
      </p>
      <input
        ref={upload}
        type="file"
        hidden
        accept="image/gif,image/png,image/jpeg,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void update(savePortrait(actionRef.current, file));
        }}
      />
      <div className="grid grid-cols-2 gap-3">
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
                className="flex w-full cursor-pointer flex-col items-center gap-2 p-3 text-xs hover:text-primary"
                onClick={() => {
                  actionRef.current = action;
                  upload.current?.click();
                }}
              >
                <Face action={action} name="" size={72} />
                {m(actions[action])}
              </button>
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
    </div>
  );
}
