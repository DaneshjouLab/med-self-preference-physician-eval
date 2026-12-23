"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDndContext,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { competitionRanks, placeEntry, sortLabelsByScore, strictRanking, type Ranking, type RankPlacement } from "@/lib/evaluation";
import type { Differences } from "@/server/differences";
import { Button, cx } from "./ui";

interface SummaryProps {
  /** "Response" or "Conversation". */
  noun: string;
  differences?: Differences;
  summaries?: Record<string, string>;
  labels: string[];
  onJump: (label: string) => void;
}

interface RankingControlsProps extends SummaryProps {
  ranking: Ranking | null;
  allowTies: boolean;
  confirmed: boolean;
  confidence: number | null;
  modified: boolean;
  previews: Record<string, string>;
  rubricRequired: boolean;
  /** Total rubric score (0–25) per label when rubric scoring is enabled. */
  scores?: Record<string, number | null>;
  /** True per label when a clinically significant error is flagged. */
  errorFlags?: Record<string, boolean>;
  disabled: boolean;
  onReorder: (next: Ranking | null, modified: boolean) => void;
  onConfidenceChange: (value: number | null) => void;
  onConfirm: () => void;
}

export function RankingPanel({
  unitNoun, problems, completeMessage, children, ...controls
}: RankingControlsProps & {
  unitNoun: string;
  problems: string[];
  completeMessage: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-line bg-surface lg:sticky lg:top-[84px] lg:max-h-[max(24rem,calc(100dvh-100px))]">
      <RankingControls {...controls} />
      <div className="shrink-0 space-y-3 border-t border-line p-3">
        <div role="status" className="text-sm">
          {problems.length === 0 ? (
            <span className="font-medium text-done">{completeMessage}</span>
          ) : (
            <>
              <span className="font-medium text-ink">Still needed for this {unitNoun}:</span>
              <ul className="mt-1 list-disc pl-4 text-xs leading-relaxed text-ink-2">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2 [&>*]:grow">{children}</div>
      </div>
    </div>
  );
}

function SummaryBullets({ text }: { text: string }) {
  // Prefer explicit point boundaries; older approved summaries are prose.
  const points = text.includes("\n")
    ? text.split(/\s*\n\s*/)
    : text.split(/(?<=[.!?])(?<!\b(?:[A-Za-z]\.[A-Za-z]|Dr|Mr|Mrs|Ms|Prof|St|vs|al|No)\.)\s+(?=[A-Z])/);
  return (
    <ul className="mt-1 list-disc space-y-1 pl-4 leading-relaxed text-ink-2 marker:text-muted">
      {points.map((point, index) => <li key={index}>{point}</li>)}
    </ul>
  );
}

export function SummaryPanels({ noun, labels, differences, summaries, onJump }: SummaryProps) {
  if (!differences && !summaries) return null;
  return (
    <div className="divide-y divide-line border-t border-line">
      {differences && (
        <details className="px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">Key differences</summary>
          <p className="mt-2 text-xs text-muted">AI-generated comparison. Verify against the full {noun.toLowerCase()}s.</p>
          {differences.length === 0 && <p className="mt-2">No substantive clinical differences identified.</p>}
          {differences.map(({ topic, positions }, i) => (
            <section key={i} className="mt-3">
              <h3 className="font-semibold">{topic}</h3>
              <ul className="mt-1 space-y-1.5 text-ink-2">
                {positions.map(({ labels, text }) => (
                  <li key={labels}>
                    <span className="font-medium text-ink">{[...labels].join(", ")}:</span> {text}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </details>
      )}
      {summaries && (
        <details className="px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">{noun} summaries</summary>
          <p className="mt-2 text-xs text-muted">AI-generated summaries. Select a label to read the full {noun.toLowerCase()}.</p>
          <ul className="divide-y divide-line text-ink-2">
            {labels.map((label) => (
              <li key={label} className="py-2.5 last:pb-0">
                <button
                  type="button"
                  className="cursor-pointer font-semibold text-ink underline underline-offset-2"
                  onClick={() => onJump(label)}
                >
                  {noun} {label}
                </button>
                <SummaryBullets text={summaries[label]} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// Keep hit targets fixed during a drag. Only the visual preview splits the row.
const rankCollision: CollisionDetection = ({ active, pointerCoordinates, collisionRect, droppableRects }) => {
  const y = pointerCoordinates?.y ?? collisionRect.top + collisionRect.height / 2;
  const source = active.data.current?.index;
  for (const [id, rect] of droppableRects) {
    if (y < rect.top - 4 || y > rect.bottom + 4) continue;
    const x = pointerCoordinates ? (pointerCoordinates.x - rect.left) / rect.width : 0.5;
    if (x < -0.04 || x > 1.04) return [];
    const height = (y - rect.top) / rect.height;
    // A straight vertical drag down the grip column remains a reorder.
    const origin = active.rect.current.initial;
    const vertical = !pointerCoordinates || (origin && Math.abs(pointerCoordinates.x - origin.left - 13) <= 13);
    let placement: RankPlacement = source < Number(id) ? "after" : "before";
    if (height < 0.22) placement = "before";
    else if (height > 0.78) placement = "after";
    else if (id === source) return [];
    else if (!vertical && active.data.current?.allowTies && (x < 0.4 || x > 0.6)) {
      placement = x < 0.5 ? "left" : "right";
    }
    return [{ id, data: { placement } }];
  }
  return [];
};

const rankKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
  if (event.code !== "ArrowUp" && event.code !== "ArrowDown") return;
  event.preventDefault();
  const index = context.over?.id ?? context.active?.data.current?.index;
  const row = context.droppableRects.get(Number(index) + (event.code === "ArrowUp" ? -1 : 1));
  if (row && context.collisionRect) {
    return { x: currentCoordinates.x, y: row.top + (row.height - context.collisionRect.height) / 2 };
  }
};

function RankingControls({
  noun, labels, ranking, allowTies, confirmed, confidence, modified, previews, rubricRequired, scores, errorFlags, disabled, differences,
  summaries, onReorder, onConfidenceChange, onConfirm, onJump,
}: RankingControlsProps) {
  const [dragLabel, setDragLabel] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ before: Ranking | null; after: Ranking; modified: boolean } | null>(null);
  const [hover, setHover] = useState<{ label: string; rect: DOMRect } | null>(null);
  const previewId = useId();
  const dragInstructionsId = useId();
  const dragging = dragLabel !== null;
  const groups = ranking ?? strictRanking(labels);
  const order = groups.flat();
  const ranks = competitionRanks(groups);
  const hasTies = groups.length < order.length;
  const unranked = ranking === null;
  const scoredCount = scores ? order.filter((l) => scores[l] !== null && scores[l] !== undefined).length : 0;
  const rubricIncomplete = rubricRequired && scoredCount < labels.length;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: rankKeyboardCoordinates }),
  );

  useEffect(() => {
    if (!hover) return;
    const dismiss = () => setHover(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [hover]);

  const apply = (next: Ranking) => {
    setHover(null);
    setUndo({ before: ranking, after: next, modified });
    onReorder(next, true);
  };

  const undoLast = () => {
    if (!undo || undo.after !== ranking || disabled || dragging) return;
    setHover(null);
    setUndo(null);
    onReorder(undo.before, undo.modified);
  };

  const move = (from: number, to: number) => {
    if (from < 0 || to < 0 || to >= groups.length || from === to || disabled) return;
    apply(arrayMove(groups, from, to));
  };

  const sortByScore = () => {
    if (!scores || disabled || dragging || hasTies || scoredCount === 0) return;
    const sorted = sortLabelsByScore(order, scores);
    const changed = sorted.some((l, i) => l !== order[i]);
    if (unranked || changed) apply(strictRanking(sorted));
  };

  const place = (label: string, index: number, placement: RankPlacement) => {
    if (disabled || (!allowTies && (placement === "left" || placement === "right"))) return;
    const next = placeEntry(groups, label, index, placement);
    if (next !== groups) apply(next);
  };

  const onDragEnd = ({ active, collisions }: DragEndEvent) => {
    setDragLabel(null);
    const target = collisions?.[0];
    if (target?.data?.placement) place(String(active.id), Number(target.id), target.data.placement);
  };

  return (
    <div className="min-h-0 lg:overflow-y-auto">
      <div className="border-b border-line">
        <div className="px-4 py-3">
          <h2 className="font-semibold">Rank {noun.toLowerCase()}s from best to worst</h2>
          <p className="mt-1 text-xs text-ink-2">
            {unranked && "Initial order is randomized. "}
            Drag between rows or use the arrows to set your ranking.
          </p>
          <p className="mt-1 text-xs text-muted">
            {allowTies
              ? "No clinical preference? Drag to the left or right side of another entry to tie."
              : `1 = best ${noun.toLowerCase()} · ${order.length} = worst · no ties`}
          </p>
          {hasTies && (
            <p className="mt-1 text-xs text-ink-2">
              Arrows move a whole rank. Drag an entry out to separate it.{scores && " Split ties before sorting by score."}
            </p>
          )}
        </div>
        <SummaryPanels noun={noun} labels={labels} differences={differences} summaries={summaries} onJump={onJump} />
      </div>
      <div className="px-3 pt-3 empty:hidden">
        {confirmed ? (
          <p className="rounded-lg border border-done-line bg-done-soft px-3 py-2 text-xs font-medium text-done">
            Ranking confirmed. Moving any entry{allowTies && " or changing a tie"} clears your confidence rating and requires confirmation again.
          </p>
        ) : !unranked && (
          <p className="rounded-lg border border-progress-line bg-progress-soft px-3 py-2 text-xs text-progress">
            Draft ranking. Confirm it when you are done.
          </p>
        )}
      </div>
      <div role="group" aria-label="Ranking actions" className="flex flex-wrap items-center gap-x-1 px-1.5 py-1.5">
        {scores && (
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled || dragging || hasTies || scoredCount === 0}
            title={
              hasTies ? "Split ties before sorting by score" : scoredCount === 0
                ? `Score all 5 criteria on at least one ${noun.toLowerCase()} first`
                : "Order from highest to lowest total rubric score (ties keep their current order)"
            }
            onClick={sortByScore}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path d="M2 3h7M2 7h5M2 11h3M12 3v10m-3-3 3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Sort by total score
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto"
          disabled={disabled || dragging || undo?.after !== ranking}
          aria-label="Undo last ranking change"
          title="Undo last ranking change"
          onClick={undoLast}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path d="M5.5 2 2 5.5 5.5 9M2 5.5h8a4 4 0 0 1 0 8H6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Undo
        </Button>
      </div>

      <DndContext
        id={dragInstructionsId}
        sensors={sensors}
        collisionDetection={rankCollision}
        onDragStart={({ active, activatorEvent }) => {
          setHover(null);
          setDragLabel(activatorEvent instanceof KeyboardEvent ? "" : String(active.id));
        }}
        onDragCancel={() => setDragLabel(null)}
        onDragEnd={onDragEnd}
      >
        <ol className="space-y-2 px-3 pb-3" aria-label={unranked ? "Randomized initial order" : "Ranking, best first"}>
          {groups.map((group, index) => (
            <RankRow
              key={group[0]}
              group={group}
              index={index}
              rank={ranks.get(group[0])!}
              noun={noun}
              disabled={disabled}
              onUp={index > 0 ? () => move(index, index - 1) : undefined}
              onDown={index < groups.length - 1 ? () => move(index, index + 1) : undefined}
            >
              {group.map((label) => (
                <RankEntry
                  key={label}
                  label={label}
                  index={index}
                  noun={noun}
                  rank={ranks.get(label)!}
                  total={labels.length}
                  tied={group.length > 1}
                  unranked={unranked}
                  allowTies={allowTies}
                  preview={previews[label] ?? ""}
                  previewId={hover?.label === label ? previewId : undefined}
                  onPreview={(anchor) => {
                    if (!dragging) setHover(anchor ? { label, rect: anchor.getBoundingClientRect() } : null);
                  }}
                  score={scores?.[label]}
                  hasError={Boolean(errorFlags?.[label])}
                  disabled={disabled}
                  onJump={() => onJump(label)}
                  onTie={() => place(label, index - 1, "right")}
                  onSeparate={() => place(label, index, "after")}
                />
              ))}
            </RankRow>
          ))}
        </ol>
        <DragOverlay dropAnimation={null} className="pointer-events-none">
          {!!dragLabel && (
            <span className="absolute -top-4 left-1 rounded-md bg-accent px-2 py-1 text-xs font-semibold text-white shadow-md">
              {noun} {dragLabel}
            </span>
          )}
        </DragOverlay>
      </DndContext>

      {hover && !dragging && hasTies && (
        <TiedPreview
          id={previewId}
          rect={hover.rect}
          name={`${noun} ${hover.label}`}
          summary={summaries?.[hover.label]}
          excerpt={previews[hover.label]}
          score={scores?.[hover.label]}
        />
      )}

      <div className="border-t border-line p-3">
        <fieldset className="mb-3 disabled:opacity-60" disabled={disabled || dragging}>
          <legend className="text-sm font-medium text-ink">Confidence in overall ranking</legend>
          <div className="mt-2 grid grid-cols-5 gap-1.5">
            {["Very low", "Low", "Moderate", "High", "Very high"].map((label, i) => (
              <label key={label} className="relative">
                <input
                  type="radio"
                  name="ranking-confidence"
                  value={i + 1}
                  aria-label={`Ranking confidence: ${i + 1} (${label})`}
                  checked={confidence === i + 1}
                  onChange={() => onConfidenceChange(i + 1)}
                  className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                />
                <span className="flex h-9 items-center justify-center rounded-lg border border-line text-sm font-semibold text-ink-2 peer-hover:border-line-strong peer-checked:border-accent peer-checked:bg-accent peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2">
                  {i + 1}
                </span>
              </label>
            ))}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-muted">
            <span>Very low</span>
            {confidence === null ? (
              <span>Optional</span>
            ) : !disabled && (
              <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => onConfidenceChange(null)}>
                Clear rating
              </button>
            )}
            <span>Very high</span>
          </div>
        </fieldset>
        <Button
          variant={confirmed ? "secondary" : "primary"}
          className="w-full disabled:text-ink-2"
          disabled={disabled || confirmed || dragging || rubricIncomplete}
          onClick={onConfirm}
        >
          {confirmed ? "Ranking confirmed ✓" : unranked || !modified ? "Confirm this order as my ranking" : "Confirm ranking"}
        </Button>
        {!confirmed && (rubricIncomplete || unranked || !modified) && (
          <p className="mt-2 text-xs text-muted">
            {rubricIncomplete
              ? "Complete all rubric scores to confirm your ranking."
              : "You have not reordered anything. Only confirm if this order reflects your judgment."}
          </p>
        )}
      </div>
    </div>
  );
}

function RankRow({ group, index, rank, noun, disabled, onUp, onDown, children }: {
  group: string[];
  index: number;
  noun: string;
  rank: number;
  disabled: boolean;
  onUp?: () => void;
  onDown?: () => void;
  children: ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id: index, disabled });
  const { active, collisions } = useDndContext();
  const hit = collisions?.[0];
  const placement: RankPlacement | undefined = hit?.id === index ? hit.data?.placement : undefined;
  const split = placement === "left" || placement === "right";
  const tied = group.length > 1;
  const name = tied ? `tied group ${group.join(", ")}` : `${noun} ${group[0]}`;
  return (
    <li ref={setNodeRef} className="relative flex items-center gap-1.5">
      <div className={cx("flex w-7 shrink-0 flex-col items-center justify-center rounded-md",
        tied ? "bg-accent-soft py-1 text-accent" : "h-7 bg-subtle text-muted")}>
        <span className="text-sm font-semibold tabular-nums">{rank}</span>
        {tied && <span className="text-[10px] font-semibold leading-3">Tied</span>}
      </div>
      <div className="relative min-w-0 flex-1">
        <div className={cx("grid gap-1", tied && "grid-cols-[repeat(auto-fit,minmax(80px,1fr))]", split && "opacity-0")}>
          {children}
        </div>
        {split && (
          <div key={placement} aria-hidden className={cx("rank-split pointer-events-none absolute inset-0 grid gap-1 rounded-lg bg-surface shadow-md",
            placement === "left" ? "origin-right" : "origin-left",
            group.length === 2 ? "grid-cols-3" : "grid-cols-2")}>
            <div className={cx(
              "flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-accent bg-accent-soft text-accent",
              placement === "right" && "order-last",
            )}>
              <strong className="text-sm">{active?.id}</strong>
              <span className="text-xs">Drop to tie</span>
            </div>
            {(group.length === 2 ? group : [group.join(" = ")]).map((text) => (
              <div key={text} className="flex items-center justify-center rounded-lg border border-line-strong text-center text-sm font-semibold">
                {text}
              </div>
            ))}
          </div>
        )}
      </div>
      {(placement === "before" || placement === "after") && (
        <div aria-hidden className={cx("absolute inset-x-0 h-0.5 rounded bg-accent",
          placement === "before" ? "-top-[5px]" : "-bottom-[5px]")} />
      )}
      <div className="flex shrink-0 flex-col">
        <button
          type="button"
          onClick={onUp}
          disabled={disabled || !onUp}
          aria-label={`Move ${name} up`}
          className="flex size-6 items-center justify-center rounded text-muted hover:bg-subtle hover:text-ink disabled:opacity-30"
        >
          <Chevron up />
        </button>
        <button
          type="button"
          onClick={onDown}
          disabled={disabled || !onDown}
          aria-label={`Move ${name} down`}
          className="flex size-6 items-center justify-center rounded text-muted hover:bg-subtle hover:text-ink disabled:opacity-30"
        >
          <Chevron />
        </button>
      </div>
    </li>
  );
}

function RankEntry({
  label, index, noun, rank, total, tied, unranked, allowTies, preview, previewId, onPreview,
  score, hasError, disabled, onJump, onTie, onSeparate,
}: {
  label: string;
  index: number;
  noun: string;
  rank: number;
  total: number;
  tied: boolean;
  unranked: boolean;
  allowTies: boolean;
  preview: string;
  previewId?: string;
  onPreview: (anchor: HTMLElement | null) => void;
  score?: number | null;
  hasError: boolean;
  disabled: boolean;
  onJump: () => void;
  onTie: () => void;
  onSeparate: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: label, disabled, data: { index, allowTies },
  });
  const name = `${noun} ${label}`;
  const action = tied ? `Separate ${name} into the rank below` : `Tie ${name} with the rank above`;
  return (
    <div
      ref={setNodeRef}
      onPointerEnter={(event) => {
        if (tied && event.pointerType !== "touch") onPreview(event.currentTarget);
      }}
      onPointerLeave={() => tied && onPreview(null)}
      onPointerDown={() => tied && onPreview(null)}
      className={cx(
        "flex min-h-13 min-w-0 items-center rounded-lg border",
        tied ? "rank-tied-entry" : "pr-1",
        hasError ? "border-[#f5c2bd] bg-danger-soft" : tied ? "border-accent/30 bg-accent-soft/50" : "border-line bg-surface",
        isDragging && "opacity-35",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        className="flex w-6 shrink-0 touch-none cursor-grab items-center justify-center self-stretch text-muted active:cursor-grabbing"
        aria-label={`Drag ${name}, ${unranked ? "initial position" : "currently rank"} ${rank} of ${total}${tied ? ", tied" : ""}${hasError ? ", clinically significant error flagged" : ""}`}
        {...attributes}
        {...listeners}
      >
        <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden>
          {[2, 8, 14].map((y) => [2, 8].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.4" />))}
        </svg>
      </button>
      <button type="button" onClick={onJump} aria-label={`Jump to ${name}`} title={tied ? undefined : `${name}: ${preview}`}
        aria-describedby={previewId}
        onFocus={(event) => {
          if (tied && event.currentTarget.matches(":focus-visible")) onPreview(event.currentTarget);
        }}
        onBlur={() => tied && onPreview(null)}
        className="min-w-0 flex-1 cursor-pointer text-left hover:underline">
        <span className={cx("flex items-center gap-1", tied ? "flex-col gap-0" : "justify-between")}>
          <span className={cx("truncate text-sm font-semibold", hasError && "text-danger")}>{tied ? label : name}</span>
          {score !== undefined && <span className={cx("tabular-nums text-muted", tied ? "text-[11px]" : "text-xs")}>{score === null ? "–" : `${score}/25`}</span>}
        </span>
        {hasError ? <span className="block text-xs font-semibold text-danger">Error</span>
          : !tied && <span className="block truncate text-xs text-muted">{preview}</span>}
      </button>
      {allowTies && (tied || index > 0) && (
        <button type="button" title={action} aria-label={action} disabled={disabled}
          className="ml-0.5 size-6 shrink-0 rounded text-muted hover:bg-accent-soft hover:text-accent"
          onClick={tied ? onSeparate : onTie}>
          {tied ? "×" : "="}
        </button>
      )}
    </div>
  );
}

function TiedPreview({ id, rect, name, summary, excerpt, score }: {
  id: string;
  rect: DOMRect;
  name: string;
  summary?: string;
  excerpt: string;
  score?: number | null;
}) {
  // The ranking sidebar scrolls independently. Keep the preview outside its clipping boundary.
  const width = Math.min(300, window.innerWidth - 24);
  const left = Math.max(12, Math.min(rect.left + (rect.width - width) / 2, window.innerWidth - width - 12));
  const position = rect.top > window.innerHeight - rect.bottom
    ? { bottom: window.innerHeight - rect.top + 8 }
    : { top: rect.bottom + 8 };
  return createPortal(
    <div id={id} role="tooltip" style={{ width, left, ...position }}
      className="pointer-events-none fixed z-50 rounded-lg border border-line-strong bg-surface p-3 text-xs shadow-lg">
      <div className="flex items-center justify-between gap-2 font-semibold">
        <span>{name}</span>
        {score !== undefined && <span className="tabular-nums text-accent">{score === null ? "Not fully scored" : `Score ${score}/25`}</span>}
      </div>
      <p className="mt-1.5 text-muted">{summary ? "AI-generated summary" : "Excerpt"}</p>
      {summary
        ? <SummaryBullets text={summary} />
        : <p className="mt-0.5 line-clamp-6 leading-relaxed text-ink-2">{excerpt}</p>}
    </div>,
    document.body,
  );
}

function Chevron({ up }: { up?: boolean }) {
  return (
    <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden className={up ? "rotate-180" : ""}>
      <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
