"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  competitionRanks,
  completionProblems,
  emptyEvaluationState,
  emptyResponseEvaluation,
  hasAnyInput,
  reorderRanking,
  scoreSum,
  strictRanking,
  type EvaluationState,
  type Ranking,
  type ResponseEvaluation,
} from "@/lib/evaluation";
import { STUDIES, type StudyId } from "@/lib/studies";
import type { PhysicianItemPayload } from "@/server/evaluations";
import { InstructionsDialog } from "./InstructionsDialog";
import { Markdown } from "./Markdown";
import { RankingPanel, SummaryPanels } from "./RankingPanel";
import { ResponseCard } from "./ResponseCard";
import { Button, Card, cx, Logo, Pill, SectionLabel } from "./ui";
import { StatusPill } from "./Workspace";

const EXAMPLE_TAB_LABELS: Record<StudyId, string> = {
  real_pocqi: "Single Question",
  medsp1000: "Conversation",
};

interface Props {
  examples: PhysicianItemPayload[];
  initialStudy: StudyId;
}

function previewOf(text: string) {
  return text
    .replace(/[#*_`>|[\]()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
}

export function ExampleWorkspace({ examples, initialStudy }: Props) {
  const [activeStudy, setActiveStudy] = useState<StudyId>(initialStudy);
  const [statesByStudy, setStatesByStudy] = useState<Record<string, EvaluationState>>(() =>
    Object.fromEntries(examples.map((ex) => [ex.study, ex.state])),
  );
  const [instructionsOpen, setInstructionsOpen] = useState(false);

  const payload = examples.find((e) => e.study === activeStudy) ?? examples[0];
  const { study, item, responses, config } = payload;
  const def = STUDIES[study];
  const labels = useMemo(() => responses.map((r) => r.label), [responses]);
  const previews = useMemo(
    () => Object.fromEntries(responses.map((r) => [r.label, previewOf(r.transcript?.map((t) => t.content).join(" ") ?? r.text)])),
    [responses],
  );

  const state = statesByStudy[study] ?? emptyEvaluationState(labels);
  const ranks = competitionRanks(state.ranking);
  const scores = useMemo(
    () => Object.fromEntries(labels.map((l) => [l, scoreSum(state.responses[l] ?? emptyResponseEvaluation())])),
    [labels, state.responses],
  );
  const errorFlags = useMemo(
    () => Object.fromEntries(labels.map((l) => [l, state.responses[l]?.errorFlag === "yes"])),
    [labels, state.responses],
  );
  const update = (fn: (s: EvaluationState) => EvaluationState) => {
    setStatesByStudy((prev) => ({
      ...prev,
      [study]: fn(prev[study] ?? emptyEvaluationState(labels)),
    }));
  };

  const setResponse = (label: string, next: ResponseEvaluation) =>
    update((s) => ({ ...s, responses: { ...s.responses, [label]: next } }));
  const reorder = (next: Ranking | null, modified: boolean) => update((s) => reorderRanking(s, next, modified));
  const confirmRanking = () => update((s) => ({ ...s, ranking: s.ranking ?? strictRanking(labels), rankingConfirmed: true }));
  const reset = () =>
    setStatesByStudy((prev) => ({
      ...prev,
      [study]: emptyEvaluationState(labels),
    }));

  const jumpTo = (label: string) => {
    const el = document.getElementById(`response-${label}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    el?.querySelector("h3")?.setAttribute("tabindex", "-1");
    (el?.querySelector("h3") as HTMLElement | null)?.focus({ preventScroll: true });
  };

  const problems = completionProblems(labels, state, config, def.candidateNoun);
  const status = problems.length === 0 ? "complete" : hasAnyInput(state) ? "in_progress" : "not_started";

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-5 gap-y-2 px-6 py-3">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="font-semibold">Medical LLM Physician Evaluation</span>
            <Pill tone="accent">Example preview</Pill>
          </div>
          {examples.length > 1 && (
            <div className="flex items-center gap-1 rounded-lg border border-line bg-subtle p-1" role="tablist" aria-label="Study example">
              {examples.map((ex) => {
                const active = ex.study === study;
                return (
                  <button
                    key={ex.study}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveStudy(ex.study)}
                    className={cx(
                      "rounded-md px-3 py-1 text-sm font-medium transition",
                      active ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink",
                    )}
                  >
                    {EXAMPLE_TAB_LABELS[ex.study]}
                  </button>
                );
              })}
            </div>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2 text-sm">
            <Button onClick={() => setInstructionsOpen(true)}>Instructions</Button>
            <Button onClick={reset} disabled={!hasAnyInput(state)}>
              Reset
            </Button>
            <Link
              href="/login"
              className="inline-flex h-9 items-center justify-center rounded-lg border border-accent bg-accent px-3.5 text-sm font-medium text-white hover:bg-accent-hover"
            >
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-6 py-5">
        <div className="rounded-xl border border-line bg-subtle px-4 py-3 text-sm text-ink-2">
          <strong className="text-ink">Interactive example (no login required).</strong> Explore the {def.name} evaluation interface
          below—score responses, rank all eight, and view the rubric instructions. Nothing entered on this page is saved.
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-5">
            <Card>
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3.5">
                <span className="text-lg font-bold">{def.unitNoun === "scenario" ? "Scenario" : "Question"} 1</span>
                <Pill>Example · {def.name}</Pill>
                <span className="ml-auto">
                  <StatusPill status={status} />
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
              key={study}
              differences={payload.differences}
              summaries={payload.summaries}
              noun={def.candidateNoun}
              unitNoun={def.unitNoun}
              problems={problems}
              completeMessage={`This example ${def.unitNoun} is complete (practice mode — nothing is saved).`}
              labels={labels}
              ranking={state.ranking}
              allowTies={config.rankingMode === "ties_allowed"}
              confirmed={state.rankingConfirmed}
              confidence={state.rankingConfidence}
              onConfidenceChange={(rankingConfidence) => update((s) => ({ ...s, rankingConfidence }))}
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
              <Button onClick={reset} disabled={!hasAnyInput(state)}>
                Reset example
              </Button>
              <Link
                href="/login"
                className="inline-flex h-9 items-center justify-center rounded-lg border border-accent bg-accent px-3.5 text-sm font-medium text-white hover:bg-accent-hover"
              >
                Sign in to grade →
              </Link>
            </RankingPanel>
          </aside>
        </div>
      </main>

      <InstructionsDialog open={instructionsOpen} onClose={() => setInstructionsOpen(false)} config={config} study={study} />
    </div>
  );
}
