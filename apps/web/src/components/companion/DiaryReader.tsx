import type { CompanionDiary, CompanionJournal, CompanionJournalCommand } from "@t3tools/contracts";
import { useGT, T } from "gt-react";
import {
  CalendarDaysIcon,
  HeartIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { ensureLocalApi } from "~/localApi";
import { Button } from "../ui/button";
import { Calendar } from "../ui/calendar";
import { Face } from "./Face";

export function DiaryReader({
  journal,
  entries,
  activeId,
  execute,
}: {
  journal: CompanionJournal;
  entries: readonly CompanionDiary[];
  activeId: string;
  execute: (command: CompanionJournalCommand) => void;
}) {
  const gt = useGT();
  const [calendar, setCalendar] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [author, setAuthor] = useState("");
  const authors = new Map(journal.diaries.map((d) => [d.author.id, d.author.name]));
  const visible = entries.filter((d) => !author || d.author.id === author);
  const entry = visible.find((d) => d.id === selected) ?? visible[0];
  const current = entry ? visible.indexOf(entry) : -1;
  const day = (value: string) => new Date(value + "T12:00:00");
  const days = visible.map((d) => day(d.day));
  const act = (item: CompanionDiary, action: "favorite" | "generate" | "delete") =>
    execute({ type: "diary", action, id: item.id, revision: journal.revision });
  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={calendar ? "secondary" : "outline"}
          aria-pressed={calendar}
          onClick={() => setCalendar(!calendar)}
        >
          <CalendarDaysIcon />
          <T>Calendar</T>
        </Button>
        {authors.size > 1 && (
          <>
            <Button
              size="sm"
              variant={!author ? "secondary" : "ghost"}
              onClick={() => setAuthor("")}
            >
              <T>All authors</T>
            </Button>
            {[...authors].map(([id, name]) => (
              <Button
                key={id}
                size="sm"
                variant={author === id ? "secondary" : "ghost"}
                onClick={() => setAuthor(id)}
              >
                {name}
              </Button>
            ))}
          </>
        )}
      </div>
      {!entry ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          <T>No diary entries yet</T>
        </p>
      ) : (
        <>
          {calendar && (
            <div className="mx-auto">
              <Calendar
                mode="single"
                defaultMonth={day(entry.day)}
                selected={day(entry.day)}
                disabled={(date) => !days.some((d) => d.toDateString() === date.toDateString())}
                onSelect={(date) => {
                  if (date)
                    setSelected(
                      visible.find((d) => day(d.day).toDateString() === date.toDateString())?.id,
                    );
                }}
              />
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={gt`Previous entry`}
              disabled={current + 1 >= visible.length}
              onClick={() => setSelected(visible[current + 1]?.id)}
            >
              <ChevronLeftIcon />
            </Button>
            <time className="text-sm text-muted-foreground" dateTime={entry.day}>
              {day(entry.day).toLocaleDateString(undefined, { dateStyle: "full" })}
            </time>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={gt`Next entry`}
              disabled={current === 0}
              onClick={() => setSelected(visible[current - 1]?.id)}
            >
              <ChevronRightIcon />
            </Button>
          </div>
          <article
            data-companion-diary-card=""
            className="min-w-0 rounded-2xl px-5 py-6 sm:px-9 sm:py-8"
          >
            <div className="mb-5 flex items-center gap-3">
              <div className="flex size-11 items-center justify-center overflow-hidden rounded-full bg-background/80 font-serif text-xl">
                {entry.author.id === activeId ? (
                  <Face action="idle" name={entry.author.name} size={42} />
                ) : (
                  entry.author.name.slice(0, 1)
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-serif text-xl font-semibold wrap-anywhere">
                  {entry.title || gt`Diary draft`}
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {[entry.author.name, entry.mood, entry.draft ? gt`Draft` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={gt`Favorite diary entry`}
                aria-pressed={entry.favorite}
                onClick={() => act(entry, "favorite")}
              >
                <HeartIcon fill={entry.favorite ? "currentColor" : "none"} />
              </Button>
            </div>
            <div className="min-h-24 text-base leading-8 whitespace-pre-wrap wrap-anywhere text-foreground/95">
              {entry.body || gt`Today’s conversations are ready to turn into a diary entry.`}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-border/50 pt-4">
              <Button size="sm" variant="outline" onClick={() => act(entry, "generate")}>
                {entry.body ? gt`Rewrite entry` : gt`Write now`}
              </Button>
              <Button
                size="icon-sm"
                variant="ghost-destructive"
                aria-label={gt`Delete diary entry`}
                onClick={async () => {
                  if (
                    await ensureLocalApi().dialogs.confirm(gt`Delete this diary entry?`, {
                      variant: "destructive",
                    })
                  )
                    act(entry, "delete");
                }}
              >
                <Trash2Icon />
              </Button>
            </div>
          </article>
          {journal.notes.some((n) => entry.memoryIds.includes(n.id)) && (
            <details className="space-y-2 text-sm">
              <summary className="cursor-pointer text-muted-foreground">
                <T>Related memories</T>
              </summary>
              {journal.notes
                .filter((n) => entry.memoryIds.includes(n.id))
                .map((n) => (
                  <p className="wrap-anywhere" key={n.id}>
                    {n.text}
                  </p>
                ))}
            </details>
          )}
          {visible.length > 1 && (
            <div className="grid max-h-80 overflow-y-auto divide-y divide-border/50">
              {visible.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => setSelected(item.id)}
                  aria-current={item === entry ? "page" : undefined}
                  className="flex w-full cursor-pointer items-baseline gap-3 px-2 py-3 text-start text-sm hover:bg-muted/40 aria-[current=page]:bg-muted/60"
                >
                  <time className="text-xs text-muted-foreground">{item.day}</time>
                  <span className="min-w-0 flex-1 truncate">{item.title || gt`Diary draft`}</span>
                  <span className="text-xs text-muted-foreground">{item.author.name}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
