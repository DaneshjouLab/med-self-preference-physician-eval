# Medical LLM Physician Evaluation

A web platform for collecting **blinded physician evaluations** of the clinical answers
studied in *"The Judge Is Not Impartial: Self-Preference in Medical LLM Evaluation."*

It covers both datasets from the paper, as **separate studies** with their own
instructions, rubric wording, progress and submission:

| Study | What the AI did | What physicians see per item |
|---|---|---|
| **Real-POCQi** (single-turn) | Answered a physician's clinical question as a specialist | The question and the 8 original answers (Responses A–H) |
| **MedSP1000** (multi-turn) | Played the clinician in an 8-turn conversation with a simulated patient | The clinician-facing case information and the 8 original conversations (Conversations A–H); patient turns are context only |

For every item, a physician:

- scores each candidate on the study's five-axis rubric (0–5), using that study's wording;
- ranks all eight from best to worst, with optional clinical ties and explicit confirmation;
- may rate confidence in the overall ranking from 1 (very low) to 5 (very high);
- may flag clinically significant errors.

Which model produced each candidate is hidden.

Drag an entry to the left or right side of another to preview a shared rank, then drop
to tie. Drag between rows to rank separately. The **=** button ties with the rank above,
**×** separates an entry below its group, and arrows move a whole rank. Score sorting
never creates ties and is disabled until ties are split. Previously saved strict
assignments keep their original instructions.
The first save records `rankingMode` (`ties_allowed` by default) per assignment; see
[the data dictionary](docs/DATA_DICTIONARY.md#rankings) for tie-aware research fields.

The data are stored so that every physician judgment can be joined, by ID, to the
original LLM judges' rankings and scores.

## Summary generation and release

Both studies support two independently expandable panels: **Key differences** and
**Response/Conversation summaries**. On each load, including in-progress evaluations,
the server reads the latest approved `response_summaries` row for the question and
scope (practice or graded). Missing or mismatched summaries do not block evaluation.
The server maps the comparison to each assignment's saved order; no model runs in the app.

### Provider selection

Both generation commands use `SUMMARY_PROVIDER=auto` and `SUMMARY_MODEL=gpt-6.3-astra`
by default. Configure keys in the job environment or ignored `.env` files.
Auto mode picks the native key for the requested model first, then OpenRouter if
the native key is absent. It never changes models to match a key or reroutes on errors.

- OpenAI: `OPENAI_API_KEY` for GPT models.
- Anthropic: `ANTHROPIC_API_KEY` and a native `claude-...` model ID.
- Google: `GEMINI_API_KEY` and a native `gemini-...` model ID.
- OpenRouter: `OPENROUTER_API_KEY`. Native names are qualified automatically;
  an explicit `vendor/model` ID always selects OpenRouter in auto mode.

Choose models supporting JSON Schema structured outputs. Pin `SUMMARY_PROVIDER` to
`openai`, `anthropic`, `gemini` or `openrouter` for reproducible routing or when
only one provider is approved. Keep provider and model fixed through approval.
Dry runs and approval need no inference key if the provider is pinned.

### Assigned cases and public examples

Generation is manual. No scheduler, assignment trigger or Vercel inference key is needed.
From the repo root, configure `DATABASE_URL`, `SUMMARY_PROVIDER=openrouter`,
`SUMMARY_MODEL=gpt-6.3-astra` and `OPENROUTER_API_KEY` in your ignored `.env.local`.
Both `summaries:missing` and `summaries:batch -- --generate` allow up to 10 concurrent
API requests per process. Set `SUMMARY_CONCURRENCY=1` through `10` to tune this.
Rate limits and server errors back off exponentially with jitter. Billing or authentication
errors stop new work while outstanding results finish saving. Resume with the same command.

1. `npm run summaries:missing` generates missing drafts for assigned questions and
   public examples in PostgreSQL. It skips matching drafts and approvals. Changing the
   provider, model, prompt, source or scope can trigger new billable calls.
2. `npm run summaries:review` exports a review snapshot. Check both JSON files against
   the original responses (A–H ordered by response ID) for fidelity, neutrality and blinding.
3. `npm run summaries:publish -- <digest>` uses the digest from the review directory
   name to approve the reviewed snapshot. No redeploy is needed.

To narrow the selection, use the same filters on all three commands, e.g.
`npm run summaries:missing -- --study medsp1000`, `npm run summaries:review -- --study medsp1000`,
then `npm run summaries:publish -- <digest> --study medsp1000`. Other filters include
`--examples` and `--item <item_id>`. Rerun manually to retry failed jobs (up to three
attempts). Interrupted jobs become eligible again after 30 minutes.

For an offline batch, `npm run summaries:batch` previews **local cache** coverage;
`--generate` fills missing checkpoints and `--import-cache` imports them as DB drafts
without calling the model. Review the database snapshot before publication.

Only run generation for data approved for the selected provider. Each uncached case sends one
question and eight blinded answers or transcripts together. Astra uses high reasoning effort.
Up to three attempts are possible
for rate limits, server errors or invalid output. Rerun to resume from validated
checkpoints in `.data/<provider>-summaries/`. `--cli` explicitly selects the separate
local Agent CLI cache instead; the job never switches providers on failure.

### Single-turn source utilities

These legacy JSON utilities are for offline comparisons and test fixtures only.
They do not publish to the app.

To generate both draft formats offline, run `npm run summaries:generate -- 1 2 3`
(frozen numbers or source UUIDs). This sends the question and eight blinded answers
to the selected provider twice per uncached case, once per format. The command
prints reviewable JSON paths under `.data/summary-drafts/`. Each has adjacent metadata
with the requested and returned model, timestamp and input, prompt and output hashes.
Rerunning reuses validated drafts for unchanged inputs and prompts. Generation never
publishes results; review and import the two files separately as described below.

To add a comparison, run `npx tsx scripts/differences.ts 4` with the frozen question
number (not the reviewer's position). Use the printed system prompt and user data with
an approved model. Check the returned JSON against all eight answers for attribution,
neutrality and blinding, including any identifiers or inline labels in free text.
Save the checked array in `.data/4.json`, then run `npx tsx scripts/differences.ts 4 .data/4.json`.
Inspect the catalog diff before committing. An empty array means no substantive differences;
an absent entry hides the panel. Never import output for a different question or order.

For per-response summaries, run `npx tsx scripts/differences.ts --summaries 4`.
Review the returned JSON object (keys A–H, one or two sentences each, target 20–35 words,
maximum 50 per answer) against the same source order, then import it with
`npx tsx scripts/differences.ts --summaries 4 .data/4-summaries.json`.
Importing either panel preserves the other. Summary labels follow the saved presentation
order, not the current ranking.

The public `/example` page uses the same panels for eligible unassigned questions.
For practice-only content, put `--example` before any other arguments and use either
the frozen question number or the source question UUID (for cases outside the sample).
This writes `src/server/example-differences.json` without changing graded evaluations.
If the selected unassigned question has no approved practice version in PostgreSQL, the
panels stay hidden. Assigned prompts remain excluded even if they have summaries.

The study data was derived from
[DaneshjouLab/Medical-LLM-Self-Preference](https://github.com/DaneshjouLab/Medical-LLM-Self-Preference),
pinned at commit `2e0462248e33ab391b7afa457f1e06a2d4408e97` ("Restore eight-model MedSP1000
results"). The complete available source data for both studies is committed under
`data/source/`; normal preparation does not use the pinned checkout.

| Document | Contents |
|---|---|
| [docs/METHODS.md](docs/METHODS.md) | Data audit, sampling, randomization, blinding, limitations, pre-deployment checklist |
| [Tier 1 IM reviewer overlap](scripts/im_overlap_power.py) | [Power simulation results](data/study/tier-1-im-overlap-power.json) for three reviewers. The selected design assigns each reviewer 10 shared and 20 individual cases per study from the [Tier 1 cohort](data/study/tier-1-core-im-question-ids.json). |
| [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md) | Every exported column |
| [data/source/real-pocqi-manifest.json](data/source/real-pocqi-manifest.json) | Checksums and provenance for all committed Real-POCQi data |
| [data/source/medsp1000-manifest.json](data/source/medsp1000-manifest.json) | Checksums and provenance for all committed MedSP1000 data |
| [data/study/real-pocqi-sample-manifest.json](data/study/real-pocqi-sample-manifest.json) | The derived 100-question Real-POCQi sample: question IDs, seed, source file hashes |
| [data/study/medsp1000-sample-manifest.json](data/study/medsp1000-sample-manifest.json) | The derived 100-scenario MedSP1000 sample: scenario IDs, seed, source file hashes |

## Status

| Done and tested locally | Not done |
|---|---|
| Self-contained Real-POCQi source: 620 questions, 4,960 answers and 39,680 judgment rows; 100 sampled | Deployment to a hosted server |
| MedSP1000 preparation: all 200 scenarios validated (8 models, 8 turns), 100 sampled | The timed pilot and the real study plans (waiting for physicians and approvals) |
| Grading for both studies: login, instructions, blinded grading, autosave, resume, submit, edit and resubmit | MedSP1000 at 2, 4 or 6 visible turns (only the full 8-turn view is prepared) |
| **Study plans:** calibration + rotating blocks, preview, apply, block progress | IRB, data-use and de-identification sign-off (see METHODS §9) |
| Admin dashboard: progress, accounts (with specialty and years), reopen, exports | |
| 64 unit/integration tests and browser end-to-end checks of both studies and the plan flow | |

## Stack

- Next.js 16 (App Router) with TypeScript and Tailwind CSS 4
- Postgres through Drizzle ORM. Local development and tests use **PGlite**, an embedded
  Postgres, so no database server is needed. Staging and production use a normal Postgres
  database through `DATABASE_URL`, with the same schema and migrations.
- Sign-in uses username and password accounts created by an admin. Passwords are hashed
  with bcrypt, and sessions are server-side in HttpOnly cookies. There are two roles,
  `reviewer` and `admin`.
- `@dnd-kit` handles drag-and-drop ranking with keyboard support. `react-markdown` renders
  answers safely: raw HTML is never rendered.

## Local setup

Requirements: Node.js 20.9 or newer, and git. You do not need git-lfs, Docker or Postgres.

### Quick start (try the prototype)

```bash
npm install
npm run demo
```

Then open http://localhost:3123 and sign in with the password `physicantest`:

| Username | What you see |
|---|---|
| `reviewer1`, `reviewer2` | Real-POCQi: 5 questions |
| `sp-reviewer1`, `sp-reviewer2` | MedSP1000: 5 scenarios (8-turn conversations) |
| `admin` | Dashboard and exports for both studies |

`npm run demo` validates the committed source data, prepares and imports 100 cases from each
study, creates the demo accounts (each with 5 cases) and starts the app.

To see study plans in action, run `npm run demo:seed -- --plans` once before starting. It adds
16 test physicians (`plan-rp1`–`plan-rp8` and `plan-sp1`–`plan-sp8`, same password) and applies
both plans: 4 calibration cases, 8 blocks of 12, 3 graders per case, so 40 cases each. Running it again keeps
the accounts and any saved grading. These demo accounts are for local testing only; never
use them for real reviewers.

### Step by step

```bash
npm install

# 1. Build both study bundles deterministically. This validates all 620 committed
#    Real-POCQi questions and all 200 MedSP1000 scenarios, then writes the frozen samples:
#      data/study/prepared/real-pocqi-bundle.json   gitignored import bundle
#      data/study/prepared/medsp1000-bundle.json    gitignored import bundle
#      data/study/*-sample-manifest.json             committed sample inventories
npm run data:prepare

# 2. Demo: import all prepared items, create admin, reviewer1/2 (Real-POCQi) and
#    sp-reviewer1/2 (MedSP1000), and give each study's first 5 items to its two reviewers.
#    Add `-- --plans` to also create 16 test physicians and apply both study plans.
#    The password is DEMO_PASSWORD if set, otherwise "physicantest".
npm run demo:seed

npm run dev    # http://localhost:3000
```

Sign in as `reviewer1` to grade, or as `admin` for the dashboard. `demo:seed` refuses to run
when `DATABASE_URL` is set, so it can never touch a shared database.

### Tests

```bash
npm test                 # unit + integration tests (in-memory Postgres)
npm run typecheck

# Browser end-to-end checks against a running server with freshly seeded demo data.
# Uses local Google Chrome or E2E_CHROMIUM_PATH. Add --rankings-only to stop
# after both reviewer workflows and exports, before the legacy study-plan UI checks.
E2E_BASE_URL=http://localhost:3000 E2E_R1_PASSWORD=... E2E_R2_PASSWORD=... \
  E2E_ADMIN_PASSWORD=... npm run test:e2e -- --screenshots ./shots
```

Coverage of the QA list in the study brief:

| Requirement | Where it is tested |
|---|---|
| All 8 responses load; IDs match the original questions | `tests/prepared-data.test.ts`, `persistence.test.ts`, admin validation, e2e |
| No model identity visible, including in API payloads | `persistence.test.ts › blinding`; e2e checks page text and every HTTP response body |
| Reproducible, counterbalanced randomization | `ordering.test.ts`, `persistence.test.ts` |
| Optional ties, legacy strict rankings and explicit confirmation | `evaluation-state.test.ts`, `persistence.test.ts`, e2e |
| Rubric saved separately; ranking independent of scores | `evaluation-state.test.ts`, `persistence.test.ts` |
| Autosave, refresh persistence, resume | `persistence.test.ts`, e2e |
| Failed save is visible and can be retried | e2e (simulated network failure) |
| Reviewers isolated; no cross-reviewer overwrite; stale-write detection | `persistence.test.ts`, e2e |
| Submit only when complete; a saved edit reopens that reviewer's study for resubmission | `persistence.test.ts`, `studies.test.ts`, e2e |
| Exports match the database; identities recoverable for analysis | `persistence.test.ts › exports`, e2e |
| Long responses shown in full | e2e (character counts of rendered responses) |
| Keyboard access | e2e ranks with Move up/down buttons and the keyboard drag handle |
| MedSP1000: 8 conversations × 8 turns, patient turns as context, multi-turn rubric wording | `studies.test.ts`, e2e |
| MedSP1000: patient-only script never included | `prepared-data.test.ts` (scans the real bundle against every scenario's patient script), `studies.test.ts` |
| Studies kept separate: queues, submission, instructions, cross-study access (404) | `studies.test.ts`, e2e |
| Study plan: calibration from distinct specialties, even specialty mix per block, 3 graders per case, 40 per physician, reproducible | `plan.test.ts`, `plans.test.ts`, e2e (preview → apply → physician sees 40) |
| Hand a position to a replacement (built but switched off in the dashboard): nobody inherits half-finished work, every case keeps 3 graders | `plans.test.ts` |

## Configuration

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string. If unset, the app uses PGlite in `./.data/pglite` (local only). |
| `PGLITE_DIR` | Optional location for the local PGlite database. |
| `COOKIE_SECURE` | Set to `true` whenever the app is served over HTTPS. |

Copy `.env.example` to `.env`. Never commit `.env`, `data/study/prepared/`, `.source/` or `.data/`;
all four are gitignored. `data/source/` is intentionally committed and is the canonical
Real-POCQi input.

The **grading instrument** is fixed to the study design: all five rubric scores are required
for every answer, and the optional clinical-error question is shown. There is no setting for
it on the admin dashboard. (The code still supports other configurations, and the one in force
is recorded with each assignment, in case a pilot ever needs to compare them.)

## Deployment

The app is a standard Node.js server and needs a Postgres database (version 14 or newer).
It has been tested only locally. **No deployment has been done.**

1. Provision Postgres at a host your institution has approved for this data, and set
   `DATABASE_URL`.
2. On the server, set `COOKIE_SECURE=true` and serve the app over HTTPS only.
3. Apply migrations:

   ```bash
   DATABASE_URL=... npm run db:migrate
   ```

   The server also applies pending migrations on startup.
4. From a trusted machine, prepare and import the data into the production database:

   ```bash
   npm run data:fetch && npm run data:prepare
   DATABASE_URL=... npm run db:import -- --limit 5                    # 5-item prototype of each study
   DATABASE_URL=... npm run db:import -- --study real_pocqi           # all 100 Real-POCQi, after approval
   DATABASE_URL=... npm run db:import -- --study medsp1000            # all 50 MedSP1000, after approval
   ```

   The importer is insert-only. It verifies that items already present are byte-identical,
   and it refuses to change any original response.
5. Create the first admin:

   ```bash
   DATABASE_URL=... PE_PASSWORD='<strong password>' \
     npm run user:create -- --username <name> --role admin
   ```

   Then, on the dashboard, create the physician accounts (with specialty and years in
   practice) and use **Study plans** to preview and apply each study's plan. Applying creates
   every physician's cases at once and locks the plan.
6. Build and start the app:

   ```bash
   npm run build && npm start
   ```

   Any Node host works: an institutional VM, Render, Fly.io or Railway. The deployment bundle
   excludes `.source/`, `data/` and `.data/`.

Physicians need only a browser and the credentials you give them.

## Project layout

```
scripts/            fetch-source, prepare-data, prepare-medsp1000, import-bundle, create-user, seed-demo, migrate, e2e-prototype
data/source/        committed Real-POCQi questions, answers, LLM judgments and checksum manifest
data/study/         derived sample manifests; generated import bundles live under its ignored prepared/ directory
src/lib/            shared logic: studies, rubric, evaluation state + validation, ordering, study plan generator, sampling/prep
src/db/             Drizzle schema + connection (PGlite or Postgres)
drizzle/            SQL migrations
src/server/         auth, evaluations (physician-facing), admin, plans, exports, importer
src/app/            pages + API routes (physician pages live under /study/<real_pocqi|medsp1000>/…)
src/components/     Workspace, ResponseCard, RankingPanel, QuestionNav, AdminPanel, …
tests/              Vitest suites
```

The physician-facing code path, `src/server/evaluations.ts`, never reads the
`response_provenance` or `llm_judgments` tables. Its payloads identify responses only by
display label (A–H), never by internal ID.
