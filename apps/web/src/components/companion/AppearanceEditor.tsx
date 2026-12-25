import { DESKTOP_COMPANION_HEIGHT } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { FilmIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { use, useRef, useState } from "react";

import { commitNumberFieldOnEnter } from "../settings/commitNumberFieldOnEnter";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "../ui/number-field";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { AnimationPacksSection } from "./AnimationPacksSection";
import { Face } from "./Face";
import {
  actions,
  parsePortraitKey,
  PortraitContext,
  portraitSizes,
  saveDisplay,
  savePortrait,
  usePortraits,
  type Action,
  type Display,
} from "./portraits";

export function AppearanceEditor({ name }: { name: string }) {
  const { key } = use(PortraitContext);
  const environmentId = parsePortraitKey(key)?.environmentId;
  const display = usePortraits((state) => state.display);
  const portraits = usePortraits((state) => state.images[key]);
  const ready = portraits !== undefined;
  const images = portraits ?? {};
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Action>("idle");
  const upload = useRef<HTMLInputElement>(null);
  const actionRef = useRef<Action>("idle");
  const gt = useGT();
  const m = useMessages();
  const heightLabel = gt`Desktop window height (px)`;

  const defaultSaveError = gt`Could not save portrait settings`;
  const update = (task: Promise<void>, error?: string) => {
    setBusy(true);
    void task.then(
      () => setBusy(false),
      () => {
        setBusy(false);
        toastManager.add({ type: "error", title: error ?? defaultSaveError });
      },
    );
  };
  const change = (next: Partial<Display>) => update(saveDisplay({ ...display, ...next }));
  const previewPortrait = images[preview] ?? images.idle;

  return (
    <div className="space-y-6">
      <SettingsSection
        id="companion-display"
        title={gt`Display`}
        description={gt`Saved locally on this device.`}
      >
        <SettingsRow
          title={gt`Message avatar`}
          description={gt`Show the companion avatar and name above assistant messages.`}
          control={
            <Switch
              disabled={!ready || busy}
              checked={display.avatar}
              onCheckedChange={(avatar) => change({ avatar })}
            />
          }
        />
        <SettingsRow
          title={gt`Full portrait in chat`}
          description={gt`Show an animated portrait beside conversations and above the draft composer.`}
          control={
            <Switch
              disabled={!ready || busy}
              checked={display.floating}
              onCheckedChange={(floating) => change({ floating })}
            />
          }
        />
        <SettingsRow
          title={gt`Portrait size`}
          description={gt`Adjust the portrait height in chat.`}
          control={
            <ToggleGroup
              aria-label={gt`Portrait size`}
              variant="segmented"
              value={[String(display.size)]}
              onValueChange={(next) => {
                const selected = portraitSizes.find((size) => String(size) === next[0]);
                if (selected !== undefined) change({ size: selected });
              }}
            >
              {portraitSizes.map((size) => (
                <Toggle key={size} value={String(size)} disabled={!ready || busy}>
                  {size}
                </Toggle>
              ))}
            </ToggleGroup>
          }
        />
        {window.desktopBridge?.onCompanionWindowChange && (
          <>
            <SettingsRow
              title={gt`Desktop companion`}
              description={gt`Show a draggable portrait when you minimize the main window.`}
              control={
                <Switch
                  disabled={!ready || busy}
                  checked={display.desktop}
                  onCheckedChange={(desktop) => change({ desktop })}
                />
              }
            />
            {display.desktop && (
              <SettingsRow
                title={heightLabel}
                control={
                  <NumberField
                    className="w-32"
                    size="sm"
                    disabled={!ready || busy}
                    min={DESKTOP_COMPANION_HEIGHT.min}
                    max={DESKTOP_COMPANION_HEIGHT.max}
                    step={10}
                    value={display.desktopHeight}
                    onValueCommitted={(height) => {
                      if (height !== null && height !== display.desktopHeight) {
                        change({ desktopHeight: Math.round(height) });
                      }
                    }}
                  >
                    <NumberFieldGroup>
                      <NumberFieldDecrement aria-label={gt`Decrease`} />
                      <NumberFieldInput
                        aria-label={heightLabel}
                        onKeyDown={commitNumberFieldOnEnter}
                      />
                      <NumberFieldIncrement aria-label={gt`Increase`} />
                    </NumberFieldGroup>
                  </NumberField>
                }
              />
            )}
          </>
        )}
      </SettingsSection>

      <AnimationPacksSection environmentId={environmentId} />

      <SettingsSection
        id="companion-portraits"
        title={gt`Portraits`}
        description={gt`Synced across your devices with this environment. MP4 and WebM videos loop silently; GIF, WebP, PNG and JPEG images up to 16 MB are supported. A custom idle portrait covers missing actions.`}
      >
        <div className="space-y-4 p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border/70 bg-muted/25 p-3.5">
            <div className="shrink-0 rounded-full bg-background/80 ring-1 ring-border/70">
              <Face action={preview} name={name} size={76} animate full />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-sm font-medium text-foreground">{m(actions[preview])}</div>
              <p className="text-xs text-muted-foreground">
                {previewPortrait?.video ? (
                  <T>Custom looping video</T>
                ) : previewPortrait ? (
                  <T>Custom image</T>
                ) : (
                  <T>Built-in default</T>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {images[preview] && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!ready || busy}
                  onClick={() => update(savePortrait(key, preview, null))}
                >
                  <Trash2Icon />
                  <T>Reset action</T>
                </Button>
              )}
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

          <input
            ref={upload}
            type="file"
            hidden
            accept=".mp4,.webm,video/mp4,video/webm,image/gif,image/png,image/jpeg,image/webp"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) {
                update(
                  savePortrait(key, actionRef.current, file),
                  gt`Could not save this file. Check the format and available storage.`,
                );
              }
            }}
          />

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
            {(Object.keys(actions) as Action[]).map((action) => {
              const image = images[action];
              const selected = action === preview;
              return (
                <div
                  key={action}
                  className={
                    selected
                      ? "relative flex flex-col items-center rounded-xl border border-primary/60 bg-primary/5"
                      : "relative flex flex-col items-center rounded-xl border border-border/70 bg-muted/20 transition-colors hover:bg-muted/40"
                  }
                >
                  <button
                    type="button"
                    disabled={!ready || busy}
                    aria-pressed={selected}
                    className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl px-2.5 py-3 text-xs font-medium text-foreground"
                    onClick={() => setPreview(action)}
                  >
                    <Face action={action} name={name} size={56} />
                    <span className="truncate">{m(actions[action])}</span>
                  </button>
                  {image?.video && (
                    <FilmIcon className="pointer-events-none absolute start-2 top-2 size-3.5 text-muted-foreground" />
                  )}
                  {image && (
                    <div className="absolute end-1 top-1">
                      <Button
                        variant="ghost-muted"
                        size="icon-xs"
                        aria-label={gt`Remove portrait`}
                        disabled={busy}
                        onClick={() => update(savePortrait(key, action, null))}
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
      </SettingsSection>
    </div>
  );
}
