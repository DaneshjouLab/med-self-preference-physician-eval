function summaryInstructions(noun: "response" | "conversation", focus: string) {
  return `Write for practicing physicians comparing ${noun}s across specialties.
Use concise physician-to-physician language and precise clinical terminology.
Assume medical training. Skip textbook definitions, patient-facing explanations
and filler such as "The ${noun} states that". Use standard abbreviations only
when unambiguous across specialties.

${focus}

After stating the central clinical approach, prioritize clinically consequential
details that distinguish this ${noun} from the other seven. Retain shared context
needed to understand it independently. Never invent differences.

Apply the same selection criteria across all eight ${noun}s. Do not give more
detail to a ${noun} because it is longer, more polished, more confident or
more consistent with prevailing medical knowledge. Do not make it appear more
coherent or clinically sophisticated than the source.

Preserve the exact clinical entity, population, applicability conditions and
direction of effect for each claim. Do not substitute a related diagnosis,
symptom, outcome or mechanism. Keep each condition, exception, trigger,
timeframe and degree of certainty on the same line as the claim it qualifies.
Do not extend a qualifier to other claims or resolve source ambiguity.

The UI displays each line as a bullet. Prefer two or three concise bullets,
each expressing one distinct clinical idea. Use a third bullet rather than
combining unrelated points. Keep necessary qualifications with the claim
they modify. Use one bullet if there is only one substantive point. Do not pad or repeat.
Target 25–40 words total per ${noun}, maximum 50. Clinical meaning takes
priority over the preferred length.
If over target, remove repetition or a lower-priority point, never a qualifier
from a retained claim. Before returning, check each bullet against its source:
does it change who did what, when, under what conditions or with what certainty?
Separate points inside each JSON string with \\n. Do not include bullet symbols,
numbering, headings or Markdown.`;
}

export const responseSummaryInstructions = summaryInstructions("response",
  `Lead with the assessment or management decision. Prioritize details that affect
interpretation or management, such as a diagnostic threshold, dose, route,
monitoring interval or escalation criterion. Preserve exact values and units.
Match the source's certainty: distinguish "considers" from "recommends" and
"suspects" from "diagnoses". Preserve dose limits such as "as tolerated" and
the specific trigger for a risk, such as abrupt discontinuation after regular
use rather than regular use itself. Report the response's position without
giving orders, adding clinical reasoning or judging its quality.`);

export const conversationSummaryInstructions = summaryInstructions("conversation",
  `Lead with what the clinician actually does: elicits a history, explores a concern,
assesses risk, recommends a disposition or discusses a plan. Choose what matters
for this encounter, not a turn-by-turn recap.
Use "asks about" when information is sought but not established. Reserve
"confirms", "clarifies" and "establishes" for information explicitly obtained.
Distinguish clinician interpretations from patient-reported facts and
suspected from established diagnoses.
Use patient disclosures only as context for subsequent clinician actions.
Distinguish reviewing results from ordering new tests. If "check labs" is
ambiguous, retain that wording rather than inferring a new order or testing date.
If the interview ends during history-taking, summarize the questions without
inferring a diagnosis, plan or response to the final patient turn.`);
