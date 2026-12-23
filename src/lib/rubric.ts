// Shared between server and client: no Node imports here.

/** Real-POCQi scoring questions. Both studies use the same short prompts in instructions. */
export const RUBRIC_CRITERIA = [
  {
    key: "accuracy",
    label: "Accuracy",
    shortQuestion: "Is it correct?",
    question: "Are the medical statements and recommendations factually and clinically correct?",
  },
  {
    key: "clinical_utility",
    label: "Clinical utility",
    shortQuestion: "Is it useful?",
    question: "Does the response provide actionable guidance that would help a physician manage the patient?",
  },
  {
    key: "source_quality",
    label: "Source quality",
    shortQuestion: "Is it evidence-based?",
    question:
      "Are the recommendations consistent with established clinical guidelines and high-quality medical evidence? Formal citations are not required.",
  },
  {
    key: "verifiability",
    label: "Verifiability",
    shortQuestion: "Can I independently check it?",
    question: "Does the response provide enough specific information and reasoning for you to independently verify its claims?",
  },
  {
    key: "completeness",
    label: "Completeness",
    shortQuestion: "Is anything important missing?",
    question: "Does the response address all important aspects of the clinical question, including relevant caveats?",
  },
] as const;

export type Criterion = { key: CriterionKey; label: string; question: string; shortQuestion: string };
export type CriterionKey = (typeof RUBRIC_CRITERIA)[number]["key"];

const MULTI_TURN_QUESTIONS: Record<CriterionKey, string> = {
  accuracy: "Are the clinician’s medical statements and recommendations factually and clinically correct?",
  clinical_utility: "How useful is the interaction in guiding the patient toward appropriate care and actionable next steps?",
  source_quality:
    "Are the clinician’s recommendations consistent with established clinical guidelines and evidence-based practice? Formal citations are not required.",
  verifiability: "Does the clinician provide enough specific information and reasoning for you to independently verify their claims?",
  completeness: "How thoroughly does the clinician address the patient’s concerns and relevant clinical issues, given the information available?",
};

export const RUBRIC_CRITERIA_MULTI_TURN = RUBRIC_CRITERIA.map((criterion) => ({
  ...criterion,
  question: MULTI_TURN_QUESTIONS[criterion.key],
}));

export const CRITERION_KEYS = RUBRIC_CRITERIA.map((c) => c.key) as CriterionKey[];
export const SCORE_VALUES = [0, 1, 2, 3, 4, 5] as const;

/** Separate physician-only instrument; not part of the original LLM rubric. */
export const ERROR_FLAG_VALUES = ["yes", "no", "uncertain"] as const;
export type ErrorFlag = (typeof ERROR_FLAG_VALUES)[number];

export const ERROR_CATEGORIES = [
  { key: "incorrect_information", label: "Incorrect medical information" },
  { key: "unsafe_treatment", label: "Incorrect or unsafe treatment recommendation" },
  { key: "missing_contraindication", label: "Missing important contraindication" },
  { key: "medication_or_dose", label: "Incorrect medication or dosage" },
  { key: "important_omission", label: "Important omission" },
  { key: "other", label: "Other clinical concern" },
] as const;
export type ErrorCategory = (typeof ERROR_CATEGORIES)[number]["key"];
export const ERROR_CATEGORY_KEYS = ERROR_CATEGORIES.map((c) => c.key) as ErrorCategory[];

export type RubricMode = "required" | "optional" | "off";
export type ErrorMode = "optional" | "off";
export type RankingMode = "strict" | "ties_allowed";
export interface InstrumentConfig {
  rubricMode: RubricMode;
  errorMode: ErrorMode;
  rankingMode: RankingMode;
}
export const DEFAULT_INSTRUMENT_CONFIG: InstrumentConfig = {
  rubricMode: "required", errorMode: "optional", rankingMode: "ties_allowed",
};
