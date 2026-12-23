"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState, type ReactNode } from "react";
import { sortLabelsByScore } from "@/lib/evaluation";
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
  ranking: string[] | null;
  confirmed: boolean;
  confidence: number | null;
  modified: boolean;
  previews: Record<string, string>;
  /** Total rubric score (0–25) per label when rubric scoring is enabled. */
  scores?: Record<string, number | null>;
  /** True per label when a clinically significant error is flagged. */
  errorFlags?: Record<string, boolean>;
  disabled: boolean;
  onReorder: (next: string[]) => void;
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
                <p className="mt-1">{summaries[label]}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function RankingControls({
  noun, labels, ranking, confirmed, confidence, modified, previews, scores, errorFlags, disabled, differences,
  summaries, onReorder, onConfidenceChange, onConfirm, onJump,
}: RankingControlsProps) {
  const [dragging, setDragging] = useState(false);
  const order = ranking ?? labels;
  const unranked = ranking === null;
  const scoredCount = scores ? order.filter((l) => scores[l] !== null && scores[l] !== undefined).length : 0;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || disabled) return;
    onReorder(arrayMove(order, from, to));
  };

  const sortByScore = () => {
    if (!scores || disabled || dragging || scoredCount === 0) return;
    const sorted = sortLabelsByScore(order, scores);
    const changed = sorted.some((l, i) => l !== order[i]);
    if (unranked || changed) onReorder(sorted);
  };

  const onDragEnd = (e: DragEndEvent) => {
    setDragging(false);
    if (!e.over || e.active.id === e.over.id) return;
    move(order.indexOf(String(e.active.id)), order.indexOf(String(e.over.id)));
  };

  return (
    <div className="min-h-0 lg:overflow-y-auto">
      <div className="border-b border-line">
        <div className="px-4 py-3">
          <h2 className="font-semibold">Rank {noun.toLowerCase()}s from best to worst</h2>
          <p className="mt-0.5 text-xs text-muted">1 = best {noun.toLowerCase()} · {order.length} = worst · no ties</p>
          <p className="mt-1 text-xs text-ink-2">
            {unranked && "Initial order is randomized. "}
            Drag entries or use the arrows to set your ranking.
          </p>
        </div>
        <SummaryPanels noun={noun} labels={labels} differences={differences} summaries={summaries} onJump={onJump} />
      </div>
      <div className="space-y-2 px-3 pt-3 empty:hidden">
        {confirmed ? (
          <p className="rounded-lg border border-done-line bg-done-soft px-3 py-2 text-xs font-medium text-done">
            Ranking confirmed. Moving any entry clears your confidence rating and requires confirmation again.
          </p>
        ) : !unranked && (
          <p className="rounded-lg border border-progress-line bg-progress-soft px-3 py-2 text-xs text-progress">
            Draft ranking. Confirm it when you are done.
          </p>
        )}
        {scores && (
          <Button
            size="sm"
            variant="secondary"
            className="w-full"
            disabled={disabled || dragging || scoredCount === 0}
            title={
              scoredCount === 0
                ? `Score all 5 criteria on at least one ${noun.toLowerCase()} first`
                : "Order from highest to lowest total rubric score (ties keep their current order)"
            }
            onClick={sortByScore}
          >
            Sort by total score
          </Button>
        )}
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={() => setDragging(true)}
        onDragCancel={() => setDragging(false)}
        onDragEnd={onDragEnd}
      >
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <ol className="space-y-1.5 p-3" aria-label={unranked ? "Randomized initial order" : "Ranking, best first"}>
            {order.map((label, i) => (
              <RankRow
                noun={noun}
                key={label}
                label={label}
                rank={i + 1}
                total={order.length}
                preview={previews[label] ?? ""}
                showScore={Boolean(scores)}
                score={scores ? (scores[label] ?? null) : null}
                hasError={Boolean(errorFlags?.[label])}
                unranked={unranked}
                disabled={disabled}
                onUp={() => move(i, i - 1)}
                onDown={() => move(i, i + 1)}
                onJump={() => onJump(label)}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>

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
          className="w-full"
          disabled={disabled || confirmed || dragging}
          onClick={onConfirm}
        >
          {confirmed ? "Ranking confirmed ✓" : unranked || !modified ? "Confirm this order as my ranking" : "Confirm ranking"}
        </Button>
        {!confirmed && (unranked || !modified) && (
          <p className="mt-2 text-xs text-muted">
            You have not reordered anything. Only confirm if this order reflects your judgment.
          </p>
        )}
      </div>
    </div>
  );
}

function RankRow({
  noun,
  label,
  rank,
  total,
  preview,
  showScore,
  score,
  hasError,
  unranked,
  disabled,
  onUp,
  onDown,
  onJump,
}: {
  noun: string;
  label: string;
  rank: number;
  total: number;
  preview: string;
  showScore: boolean;
  score: number | null;
  hasError: boolean;
  unranked: boolean;
  disabled: boolean;
  onUp: () => void;
  onDown: () => void;
  onJump: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: label, disabled });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cx(
        "flex items-center gap-2 rounded-lg border px-2 py-1.5",
        isDragging
          ? "z-10 border-accent bg-surface shadow-md"
          : hasError
            ? "border-[#f5c2bd] bg-danger-soft/45"
            : "border-line bg-surface",
      )}
    >
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-subtle text-sm font-semibold tabular-nums text-muted"
        aria-hidden
      >
        {rank}
      </span>
      <button
        type="button"
        className={cx("flex h-7 w-5 shrink-0 cursor-grab items-center justify-center text-muted active:cursor-grabbing", disabled && "cursor-not-allowed")}
        aria-label={`Drag ${noun} ${label}, ${unranked ? "initial position" : "currently rank"} ${rank} of ${total}${hasError ? ", clinically significant error flagged" : ""}`}
        {...attributes}
        {...listeners}
      >
        <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden>
          {[2, 8, 14].map((y) => [2, 8].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.4" />))}
        </svg>
      </button>
      <button
        type="button"
        onClick={onJump}
        className="group/jump min-w-0 flex-1 cursor-pointer text-left"
        title={`${hasError ? "Clinically significant error flagged — " : ""}Jump to ${noun} ${label}`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span
            className={cx(
              "truncate text-sm font-semibold underline-offset-2",
              "group-hover/jump:text-blue-700 group-hover/jump:underline",
              "group-focus-visible/jump:text-blue-700 group-focus-visible/jump:underline",
              hasError && "text-danger",
            )}
          >
            {noun} {label}
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {hasError && (
              <span className="rounded bg-danger-soft px-1.5 py-0.5 text-[0.68rem] font-semibold leading-none text-danger">
                Error
              </span>
            )}
            {showScore && (
              <span className={cx("text-xs font-medium tabular-nums", hasError ? "text-danger/80" : "text-muted")}>
                {score !== null ? `${score}/25` : "–"}
              </span>
            )}
          </span>
        </div>
        <div className="truncate text-xs text-muted">{preview}</div>
      </button>
      <div className="flex shrink-0 flex-col">
        <button
          type="button"
          onClick={onUp}
          disabled={disabled || rank === 1}
          aria-label={`Move ${noun} ${label} up`}
          className="flex h-5 w-8 items-center justify-center rounded text-muted hover:bg-subtle hover:text-ink disabled:opacity-30"
        >
          <Chevron up />
        </button>
        <button
          type="button"
          onClick={onDown}
          disabled={disabled || rank === total}
          aria-label={`Move ${noun} ${label} down`}
          className="flex h-5 w-8 items-center justify-center rounded text-muted hover:bg-subtle hover:text-ink disabled:opacity-30"
        >
          <Chevron />
        </button>
      </div>
    </li>
  );
}

function Chevron({ up }: { up?: boolean }) {
  return (
    <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden className={up ? "rotate-180" : ""}>
      <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
