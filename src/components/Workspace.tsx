"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  competitionRanks, completionProblems, emptyResponseEvaluation, reorderRanking, scoreSum, strictRanking,
  type EvaluationState, type Ranking, type ResponseEvaluation,
} from "@/lib/evaluation";
import { STUDIES } from "@/lib/studies";
import type { PhysicianItemPayload, QueueEntry } from "@/server/evaluations";
import { InstructionsDialog } from "./InstructionsDialog";
import { Markdown } from "./Markdown";
import { LogoutButton } from "./LogoutButton";
import { QuestionNav } from "./QuestionNav";
import { RankingPanel, SummaryPanels } from "./RankingPanel";
import { ResponseCard } from "./ResponseCard";
import { Button, Card, cx, Logo, Pill, SectionLabel } from "./ui";

type SaveStatus = "saved" | "unsaved" | "saving" | "error";
const AUTOSAVE_DELAY_MS = 700;

interface Props {
  payload: PhysicianItemPayload;
  queue: QueueEntry[];
  reviewerCode: string;
  displayName: string | null;
  /** Show a link back to the study picker when the reviewer has more than one study. */
  hasOtherStudies: boolean;
}

function previewOf(text: string) {
  return text
    .replace(/[#*_`>|[\]()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
}

export function Workspace({ payload, queue: initialQueue, reviewerCode, displayName, hasOtherStudies }: Props) {
  const router = useRouter();
  const { study, position, total, item, responses, config } = payload;
  const def = STUDIES[study];
  const labels = useMemo(() => responses.map((r) => r.label), [responses]);
  const previews = useMemo(
    () => Object.fromEntries(responses.map((r) => [r.label, previewOf(r.transcript?.map((t) => t.content).join(" ") ?? r.text)])),
    [responses],
  );

  const [state, setState] = useState<EvaluationState>(payload.state);
  const ranks = competitionRanks(state.ranking);
  const scores = useMemo(
    () => Object.fromEntries(labels.map((l) => [l, scoreSum(state.responses[l] ?? emptyResponseEvaluation())])),
    [labels, state.responses],
  );
  const errorFlags = useMemo(
    () => Object.fromEntries(labels.map((l) => [l, state.responses[l]?.errorFlag === "yes"])),
    [labels, state.responses],
  );
  const [queue, setQueue] = useState(initialQueue);
  const [submitted, setSubmitted] = useState(payload.submitted);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [instructionsOpen, setInstructionsOpen] = useState(false);

  const stateRef = useRef(state);
  const rankingReview = useRef({ confirmed: false, rated: false });
  const revisionRef = useRef(payload.revision);
  const dirtyRef = useRef(false);
  const inflightRef = useRef<Promise<boolean> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSaveOkRef = useRef(true);

  // Active (visible) time on this question, sent with each save.
  const activeMsRef = useRef(0);
  const visibleSinceRef = useRef<number | null>(null);
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible") visibleSinceRef.current = Date.now();
      else if (visibleSinceRef.current !== null) {
        activeMsRef.current += Date.now() - visibleSinceRef.current;
        visibleSinceRef.current = null;
      }
    };
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  const takeActiveMs = () => {
    const now = Date.now();
    let ms = activeMsRef.current;
    if (visibleSinceRef.current !== null) {
      ms += now - visibleSinceRef.current;
      visibleSinceRef.current = now;
    }
    activeMsRef.current = 0;
    return ms;
  };

  const doSave = useCallback(async (): Promise<boolean> => {
    const activeMsDelta = takeActiveMs();
    try {
      const res = await fetch(`/api/studies/${study}/evaluations/${position}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          state: stateRef.current, baseRevision: revisionRef.current, activeMsDelta,
          rankingMode: config.rankingMode, rankingReview: rankingReview.current,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Save failed (HTTP ${res.status})`);
      revisionRef.current = body.revision;
      setSubmitted(false);
      setQueue((q) => q.map((e) => (e.position === position ? { ...e, status: body.status } : e)));
      setSaveError(null);
      return true;
    } catch (err) {
      activeMsRef.current += activeMsDelta;
      setSaveError(err instanceof Error ? err.message : "Save failed");
      return false;
    }
  }, [study, position, config.rankingMode]);

  const flush = useCallback(async (): Promise<boolean> => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (inflightRef.current) await inflightRef.current;
    if (!dirtyRef.current) return lastSaveOkRef.current;
    dirtyRef.current = false;
    setSaveStatus("saving");
    const p = doSave();
    inflightRef.current = p;
    const ok = await p;
    inflightRef.current = null;
    lastSaveOkRef.current = ok;
    if (!ok) {
      dirtyRef.current = true;
      setSaveStatus("error");
      return false;
    }
    if (dirtyRef.current) return flush();
    setSaveStatus("saved");
    return true;
  }, [doSave]);

  const update = useCallback(
    (fn: (s: EvaluationState) => EvaluationState) => {
      setState((prev) => {
        const next = fn(prev);
        stateRef.current = next;
        return next;
      });
      dirtyRef.current = true;
      setSaveStatus((s) => (s === "error" ? "error" : "unsaved"));
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
    },
    [flush],
  );

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current || inflightRef.current) {
        void flush();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [flush]);

  const navigate = async (href: string) => {
    const ok = await flush();
    if (!ok && !window.confirm(`Your latest changes could not be saved. Leave this ${def.unitNoun} anyway?`)) return;
    router.push(href);
    router.refresh();
  };
  const goTo = (p: number) => navigate(`/study/${study}/q/${p}`);

  const setResponse = (label: string, next: ResponseEvaluation) =>
    update((s) => ({ ...s, responses: { ...s.responses, [label]: next } }));
  const reorder = (next: Ranking | null, modified: boolean) => {
    rankingReview.current = { confirmed: false, rated: false };
    update((s) => reorderRanking(s, next, modified));
  };
  const confirmRanking = () => {
    rankingReview.current.confirmed = true;
    update((s) => ({ ...s, ranking: s.ranking ?? strictRanking(labels), rankingConfirmed: true }));
  };
  const rateRanking = (rankingConfidence: number | null) => {
    rankingReview.current.rated = rankingConfidence !== null;
    update((s) => ({ ...s, rankingConfidence }));
  };
  const jumpTo = (label: string) => {
    const el = document.getElementById(`response-${label}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    el?.querySelector("h3")?.setAttribute("tabindex", "-1");
    (el?.querySelector("h3") as HTMLElement | null)?.focus({ preventScroll: true });
  };

  const problems = completionProblems(labels, state, config, def.candidateNoun);
  const completed = queue.filter((q) => q.status === "complete").length;
  const isLast = position === total;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-5 gap-y-2 px-6 py-3">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="font-semibold">Medical LLM Physician Evaluation</span>
            <Pill tone="accent">{def.name}</Pill>
            {hasOtherStudies && (
              <button type="button" onClick={() => navigate("/studies")} className="text-sm text-muted underline underline-offset-2 hover:text-ink">
                All studies
              </button>
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="text-muted">
              Reviewer: <span className="font-semibold text-ink">{displayName ?? reviewerCode}</span>
            </span>
            <SaveIndicator status={saveStatus} onRetry={() => void flush()} />
            <div className="flex items-center gap-2.5">
              <span className="whitespace-nowrap text-ink-2">
                {completed} of {total} {def.unitNoun}s completed
              </span>
              <div
                className="h-2 w-32 overflow-hidden rounded-full bg-line"
                role="progressbar"
                aria-label={`${def.unitNoun}s completed`}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={completed}
              >
                <div className="h-full rounded-full bg-done transition-all" style={{ width: `${(completed / total) * 100}%` }} />
              </div>
            </div>
            <Button onClick={() => setInstructionsOpen(true)}>Instructions</Button>
            <div className="flex gap-1.5">
              <Button aria-label={`Previous ${def.unitNoun}`} disabled={position === 1} onClick={() => goTo(position - 1)}>
                ←
              </Button>
              <Button aria-label={`Next ${def.unitNoun}`} disabled={isLast} onClick={() => goTo(position + 1)}>
                →
              </Button>
            </div>
            <LogoutButton beforeLogout={flush} />
          </div>
        </div>
        {saveStatus === "error" && saveError && (
          <div role="alert" className="border-t border-[#f5c2bd] bg-danger-soft">
            <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-6 py-2 text-sm text-danger">
              <span>
                <strong>Not saved:</strong> {saveError} Your changes are kept on this page.
              </span>
              <Button size="sm" variant="danger" onClick={() => void flush()}>
                Retry save
              </Button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1600px] px-6 py-5">
        <QuestionNav unitNoun={def.unitNoun} queue={queue} current={position} onSelect={goTo} onSubmit={() => navigate(`/study/${study}/submit`)} />

        {submitted ? (
          <div className="mt-4 rounded-xl border border-done-line bg-done-soft px-4 py-3 text-sm text-done">
            You’ve submitted this study. If you make changes, submit it again when you’re done.
          </div>
        ) : (payload.submitted || completed === total) && (
          <div role="status" className="mt-4 rounded-xl border border-progress-line bg-progress-soft px-4 py-3 text-sm text-progress">
            {payload.submitted ? "Your edits reopened this study." : "All evaluations are complete but not yet submitted."}{" "}
            Select <strong>Review &amp; submit</strong> when you’re ready.
          </div>
        )}

        <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-5">
            <Card>
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3.5">
                <span className="text-lg font-bold">
                  {def.unitNoun === "scenario" ? "Scenario" : "Question"} {position}
                </span>
                <Pill>
                  {position} of {total}
                </Pill>
                <span className="ml-auto">
                  <StatusPill status={queue.find((q) => q.position === position)?.status ?? "not_started"} />
                </span>
              </div>
              <div className="p-5">
                {def.promptLabel && <SectionLabel className="mb-2">{def.promptLabel}</SectionLabel>}
                <div
                  className={cx(
                    "rounded-lg border border-question-line bg-question px-5 py-4 text-[1.02rem] leading-relaxed",
                    item.itemType === "multi_turn" ? "" : "whitespace-pre-wrap",
                  )}
                >
                  {item.itemType === "multi_turn" ? <Markdown text={item.questionText} /> : item.questionText}
                </div>
              </div>
              <SummaryPanels
                noun={def.candidateNoun}
                labels={labels}
                differences={payload.differences}
                summaries={payload.summaries}
                onJump={jumpTo}
              />
            </Card>

            <div className="flex items-baseline justify-between pt-1">
              <h2 className="text-lg font-semibold">{def.candidateNoun}s</h2>
              <p className="text-sm text-muted">
                {item.itemType === "multi_turn"
                  ? "Read each conversation in full. Evaluate only the clinician. Authors are hidden."
                  : "Read each response in full. Authors are hidden."}
              </p>
            </div>

            {responses.map((r) => (
              <ResponseCard
                key={r.label}
                response={r}
                evaluation={state.responses[r.label]}
                rank={ranks.get(r.label) ?? null}
                config={config}
                noun={def.candidateNoun}
                criteria={def.criteria}
                disabled={false}
                onChange={(next) => setResponse(r.label, next)}
              />
            ))}
          </div>

          <aside className="-order-1 min-w-0 lg:order-none">
            <RankingPanel
              differences={payload.differences}
              summaries={payload.summaries}
              noun={def.candidateNoun}
              unitNoun={def.unitNoun}
              problems={problems}
              completeMessage={`This ${def.unitNoun} is complete.`}
              labels={labels}
              ranking={state.ranking}
              allowTies={config.rankingMode === "ties_allowed"}
              confirmed={state.rankingConfirmed}
              confidence={state.rankingConfidence}
              onConfidenceChange={rateRanking}
              modified={state.rankingModified}
              previews={previews}
              rubricRequired={config.rubricMode === "required"}
              scores={config.rubricMode === "off" ? undefined : scores}
              errorFlags={config.errorMode === "off" ? undefined : errorFlags}
              disabled={false}
              onReorder={reorder}
              onConfirm={confirmRanking}
              onJump={jumpTo}
            >
              <Button disabled={position === 1} onClick={() => goTo(position - 1)}>
                ← Previous
              </Button>
              {isLast ? (
                <Button variant="primary" onClick={() => navigate(`/study/${study}/submit`)}>
                  Review &amp; submit →
                </Button>
              ) : (
                <Button variant="primary" onClick={() => goTo(position + 1)}>
                  Save &amp; next {def.unitNoun} →
                </Button>
              )}
            </RankingPanel>
          </aside>
        </div>
      </main>

      <InstructionsDialog open={instructionsOpen} onClose={() => setInstructionsOpen(false)} config={config} study={study} />
    </div>
  );
}

function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  const map = {
    saved: { text: "All changes saved", cls: "bg-done-soft text-done border-done-line" },
    unsaved: { text: "Unsaved changes", cls: "bg-subtle text-ink-2 border-line" },
    saving: { text: "Saving…", cls: "bg-subtle text-ink-2 border-line" },
    error: { text: "Save error", cls: "bg-danger-soft text-danger border-[#f5c2bd]" },
  }[status];
  return (
    <span role="status" aria-live="polite" className="flex items-center gap-1.5">
      <span className={cx("rounded-full border px-2.5 py-0.5 text-xs font-medium", map.cls)}>{map.text}</span>
      {status === "error" && (
        <button type="button" onClick={onRetry} className="text-xs font-medium text-danger underline">
          Retry
        </button>
      )}
    </span>
  );
}

export function StatusPill({ status }: { status: QueueEntry["status"] }) {
  if (status === "complete") return <Pill tone="done">Completed</Pill>;
  if (status === "in_progress") return <Pill tone="progress">In progress</Pill>;
  return <Pill>Not started</Pill>;
}
