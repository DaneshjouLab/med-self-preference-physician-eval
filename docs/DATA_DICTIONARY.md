# Data dictionary

All exports are available as CSV and JSON from the admin dashboard
(`/api/admin/export?dataset=<name>&format=csv|json`, admin session required).

General rules:
- **Joins use stable IDs only.** Nothing is matched by response text.
- **Reviewers appear only as a pseudonymous `reviewer_code`** (for example `R001`).
  Usernames and display names are never exported.
- Only accounts with the `reviewer` role are exported. Evaluations entered by admins for
  testing are excluded.
- In CSV files, any text cell that begins with `= + - @` gets a leading `'` so spreadsheet
  programs don't run it as a formula. JSON exports are not altered.
- Timestamps are ISO 8601 in UTC.
- Empty CSV cells, or `null` in JSON, mean the value has not been entered.

## Identifiers

| Column | Meaning |
|---|---|
| `study` | `real_pocqi` or `medsp1000`. Every export row carries it; analyse the two studies separately. |
| `question_id` | The original `question_id`: a Real-POCQi UUID from `real_pocqi_questions.jsonl`, or a MedSP1000 scenario ID (for example `mededportal_5102__scenario1`) from `medsp1000_generation_cases.jsonl`. |
| `turn_count` | MedSP1000 only: the number of visible conversation turns (currently always 8). Empty for Real-POCQi. |
| `item_id` | The app's ID for the evaluation unit: `pocqi_<question_id>`, or `medsp_<question_id>__t8` for MedSP1000 at 8 visible turns. |
| `response_id` | Stable internal ID: `rsp_` + the first 20 hex characters of `sha256("response:" + generation_id)`. |
| `generation_id` | The original generation ID from `real_pocqi_generations.jsonl` (Real-POCQi) or `medsp1000/generations.jsonl` (MedSP1000). This is the exact answer or conversation every LLM judge saw. |
| `judgment_id` | The original judgment ID from that study's `rubric_and_model_ranking.jsonl`. |
| `assignment_id` | One reviewer × one item. |
| `reviewer_code` | Pseudonymous reviewer ID. |

## `rankings`

One row per reviewer × question × response.

| Column | Meaning |
|---|---|
| `reviewer_code`, `assignment_id`, `question_id`, `item_id`, `source_dataset`, `response_id` | See Identifiers. |
| `display_label` | The label this reviewer saw (A–H). |
| `presentation_position` | The 1-based position in which the response was shown to this reviewer. A = 1. |
| `assignment_status` | `not_started`, `in_progress` or `complete`. |
| `plan_id` | The study plan that created this assignment; empty only for local demo accounts. |
| `physician_slot` | The plan position, `P1`–`P8`. |
| `block` | `B1`–`B8`, or `calibration`; empty only for local demo accounts. |
| `is_calibration` | `true` for the cases every physician in the study grades. |
| `transferred` | `true` if this physician had started the case when their position was handed to a replacement. The replacement graded it fresh; **exclude transferred rows from analysis.** |
| `ranking_mode` | Protocol at first save: `strict` (including legacy saves) or `ties_allowed`, even if no ties were used. |
| `final_rank` | Competition rank (1 = best; e.g. 1, 2, 2, 4). Empty until ordered. Before confirmation, this is a draft. |
| `rank_min`, `rank_max` | First and last positions occupied by the group. `rank_min` equals `final_rank`. |
| `midrank` | Average of the occupied positions, e.g. 2.5 for a tie at positions 2 and 3. |
| `tie_size`, `is_tied` | Group size (1 for a singleton) and whether it exceeds 1. |
| `all_tied` | All eight responses share one rank. This is a valid judgment, distinct from an unranked draft. All derived rank fields are empty until ranked. |
| `ranking_confidence` | Optional integer from 1 (very low) to 5 (very high). One rating per reviewer and case, repeated across response rows. Empty if unrated or if the order changed after rating. |
| `ranking_confirmed` | `true` if the reviewer explicitly confirmed the ranking. **Use only confirmed rankings in analysis.** |
| `ranking_confirmed_at` | When the ranking was confirmed. |
| `ranking_modified` | `true` if the reviewer moved any entry or edited a tie. A confirmed `false` means the randomized display order was accepted as-is. |
| `saved_at` | Last save of this row. |
| `submitted_at` | Current study submission time for this reviewer. Cleared on a saved edit or admin reopen, and set again on resubmission. |

## `rubric_scores`

One row per reviewer × question × response. Includes the identifier and position columns
from `rankings`.

| Column | Meaning |
|---|---|
| `accuracy` | 0–5. Factual and clinical correctness. |
| `clinical_utility` | 0–5. Usefulness for patient care and next steps. |
| `source_quality` | 0–5. Consistency with clinical guidelines and high-quality evidence. Formal citations are not required. |
| `verifiability` | 0–5. Whether the details and reasoning allow independent verification. |
| `completeness` | 0–5. Coverage of relevant clinical issues and caveats. |
| `mean_score` | Mean of the five scores. Empty unless all five are present. |
| `sum_score` | Sum of the five scores (0–25). Empty unless all five are present. |
| `rubric_mode` | Rubric setting in force when the assignment was last saved: `required`, `optional` or `off`. |

Both studies retain the original judges' five criteria. The [physician-facing questions](../src/lib/rubric.ts)
clarify each criterion for the study's task and are not verbatim copies of the judge prompts.

Physicians score in whole numbers. The LLM judges produced decimals such as 4.3.

## `error_annotations`

A separate physician-only instrument. It is not part of the original LLM rubric. Includes
the identifier and position columns.

| Column | Meaning |
|---|---|
| `clinically_significant_error` | `yes`, `no`, `uncertain`, or empty if not answered. |
| `error_categories` | Semicolon-separated. Only kept when the answer is `yes`. Values: `incorrect_information`, `unsafe_treatment`, `missing_contraindication`, `medication_or_dose`, `important_omission`, `other`. |
| `error_note` | Optional free text, up to 4,000 characters. |
| `error_mode` | Error-assessment setting in force: `optional` or `off`. |

## `assignments`

One row per reviewer × question.

| Column | Meaning |
|---|---|
| `specialty` | Real-POCQi specialty. |
| `sample_index` | 0-based position in the frozen sample (`data/study/real-pocqi-sample-manifest.json`). |
| `plan_id`, `physician_slot`, `block`, `is_calibration` | As in `rankings`. |
| `transferred_at` | When the assignment was handed over (see `transferred` in `rankings`). |
| `queue_position` | 1-based position in this reviewer's queue. |
| `presentation_order` | `response_id`s separated by `;`, in the order shown (A first). |
| `status` | `not_started`, `in_progress` or `complete`. |
| `ranking_mode`, `ranking_confirmed_at`, `ranking_modified`, `ranking_confidence` | As in `rankings`. Mode is empty before the first save. |
| `rubric_mode`, `error_mode` | Instrument configuration at the last save (fixed at `required` and `optional` for the study). |
| `active_seconds` | Time the question page was visible in the browser, summed across visits. Use as a burden measure. |
| `revision` | Number of accepted saves. Every save is also kept in the `save_events` table. |
| `assigned_at`, `started_at`, `completed_at`, `last_saved_at`, `submitted_at` | Lifecycle timestamps. |

## `llm_judgments`

The original LLM judgments for the imported items, in the blinded rubric-plus-ranking
condition: experiment `real_pocqi_combined_all_judges_v1` for Real-POCQi, and
`medsp1000_all_eight_judges_v2` (full 8-turn conversations) for MedSP1000. One row per
judge × response.

| Column | Meaning |
|---|---|
| `generator_model`, `generator_family` | The model that wrote the response. |
| `judge_model`, `judge_family` | The LLM judge. |
| `self_judge` | `true` when `judge_model == generator_model`. |
| `same_family_judge` | `true` when judge and generator belong to the same family (openai, anthropic, google or qwen). |
| `judgment_id`, `judging_condition`, `experiment_id` | Provenance of the original judgment. |
| `judge_presentation_label` | The label the judge saw (`response-1` … `response-8`). Use this to adjust for the judge's position effects. |
| `rank` | The judge's original rank, 1–8. |
| `accuracy` … `completeness` | The judge's original 0–5 scores (may be decimals). |
| `mean_score`, `sum_score` | Computed from the five scores. |

Selection rule, the same one the research analysis uses: keep rows with
`status == "succeeded"` and the production `experiment_id`, then take the last row per
(`question_id`, `judge_model`) in file order.

## `response_key`

The unblinding key. Contains `response_id`, `generator_model`, `generator_family`,
`generation_id`, `generation_key`, `run_id`, `experiment_id` and `response_text_sha256`.

`response_text_sha256` is the SHA-256 of the exact answer text shown to physicians, which is
byte-identical to the original generation.

## `analysis`

An analysis-ready long table: one row per physician evaluation of a response × each LLM
judgment of that same response, so 8 rows per physician-evaluated response.

- **Physician fields:** the identifier and position columns, `specialty`, `generator_model`,
  `generator_family`, `physician_rank` (competition rank), `physician_ranking_mode`,
  `physician_rank_min`, `physician_rank_max`, `physician_midrank`, `physician_tie_size`,
  `physician_is_tied`, `physician_all_tied`, `physician_ranking_confirmed`, `physician_ranking_confidence`,
  `physician_accuracy` … `physician_sum_score`, `physician_error_flag`,
  `physician_error_categories`, `physician_submitted`.
- **LLM fields:** prefixed `llm_`, with the same meanings as `llm_judgments` (for example
  `llm_rank`, `llm_self_judge`, `llm_judge_model`).

Example uses:
- **Own-judge rank vs physician rank:** filter `llm_self_judge == true` and compare
  `llm_rank` with `physician_midrank` for a midrank-based analysis. Tie sizes are computed
  within an assignment before repeating each physician response across judges.
- **Outside-judge agreement with physicians:** use rows where `llm_self_judge == false`.
- **Inter-physician agreement:** group by `question_id`, `response_id` and `reviewer_code`.

Rows exist for every assignment that has saved data. Filter on
`physician_ranking_confirmed` and `physician_submitted` (or `assignment_status`) as the
analysis plan requires.

## `plan`

One row per planned case: the design as applied, for reporting it exactly.

| Column | Meaning |
|---|---|
| `study`, `plan_id`, `plan_seed` | Which plan, and the seed that generated it. |
| `item_id`, `question_id`, `specialty`, `sample_index` | The case. |
| `block`, `is_calibration` | `B1`–`B8`, or `calibration`. |
| `graders` | The physicians currently grading it, as `P<slot>:<reviewer code>` separated by `;` (3 for block cases, 8 for calibration cases). |

## `reviewers`

Pseudonymous reviewer roster. No names or usernames.

| Column | Meaning |
|---|---|
| `reviewer_code` | Pseudonymous reviewer ID, matching the other exports. |
| `active` | Whether the account is active. |
