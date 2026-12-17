"""Plan the Tier 1 physician ranking study. Run: python3 scripts/im_overlap_power.py

Requires Python >=3.10 and NumPy. Reads only the committed IDs and LLM judgments.
No physician data, DB connection, reviewer assignments or changes to study inputs.

Each study is analyzed separately. Conditional on a fixed three-physician panel,
use one observation per question after averaging any replicate assessments.
For the primary planning population, bootstrap whole 8x8 LLM matrices as templates
for new independent questions (a repeated template is a fresh synthetic case).
Also examine random subsets without replacement from the exact finite bank.
The latter uses the same population-inference test, not a finite-population
correction, so it can be conservative for the bank-specific mean.

Power is a location-shift sensitivity analysis on the *contrasts*: recenter the
Monte Carlo errors and impose each hypothetical mean, holding dispersion fixed.
This is not a forecast of human effects from LLM agreement. Each model's signed
shift is a separate marginal alternative, never a simultaneous change to all
eight ranks. No position adjustment or inference to a population of physicians.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from statistics import NormalDist

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
IDS = ROOT / "data/study/tier-1-core-im-question-ids.json"
SEED = 20261217
SHARED = (0, 5, 10, 15)
# Standard deviations relative to the across-answer SD of mean LLM ranks.
# Shared clinical signal, individual reading noise. Not estimated from physicians.
SCENARIOS = {"low": (0.75, 2.0), "middle": (0.75, 1.2), "high": (0.75, 0.65)}
PANEL_SD = 0.25
POOLED_EFFECTS = (0.10, 0.20, 0.30)
MODEL_EFFECTS = (0.25, 0.50, 1.00)


def load(study, ids):
    """Build a complete question x judge x generator cube, using exact model IDs."""
    prefix = study.replace("_", "-")
    manifest = json.loads((ROOT / f"data/source/{prefix}-manifest.json").read_text())
    source = manifest["source_files"]["judgments"]
    raw = (ROOT / source["path"]).read_bytes()
    assert hashlib.sha256(raw).hexdigest() == source["sha256"]
    index = {qid: i for i, qid in enumerate(ids)}
    assert len(index) == len(ids) >= 90
    rows = [r for r in map(json.loads, raw.splitlines()) if r["question_id"] in index]
    names = sorted({r["judge_model"] for r in rows})
    assert len(names) == 8 and set(names) == {r["generator_model"] for r in rows}
    pos = {name: i for i, name in enumerate(names)}
    cube = np.zeros((len(ids), 8, 8), dtype=int)
    responses = {}
    for r in rows:
        i, j, k = index[r["question_id"]], pos[r["judge_model"]], pos[r["generator_model"]]
        assert not cube[i, j, k]
        cube[i, j, k] = r["original_rank"]
        assert responses.setdefault((i, k), r["response_id"]) == r["response_id"]
    assert len(set(responses.values())) == len(ids) * 8
    assert np.all(np.sort(cube, axis=2) == np.arange(1, 9))
    return names, cube


def critical(n, alpha):
    """Two-sided Student t quantile, expansion through df^-3 (df >= 59)."""
    z, df = NormalDist().inv_cdf(1 - alpha / 2), n - 1
    return (z + (z**3 + z) / (4 * df)
            + (5*z**5 + 16*z**3 + 3*z) / (96*df**2)
            + (3*z**7 + 19*z**5 + 17*z**3 - 15*z) / (384*df**3))


def trial_stats(cube, panel, rng, n_trials, scenario, finite):
    """Paired designs within each batch; never count the eight answers as independent."""
    shared_sd, reader_sd = SCENARIOS[scenario]
    own = cube.diagonal(axis1=1, axis2=2)
    # Symmetric, imperfect proxy for clinical quality; no special weight on outsiders.
    center = cube.mean(axis=1)
    center = (center - 4.5) / center.std()
    # Precompute |self - human| - mean_other |other - human| at every possible human rank.
    ranks = np.arange(1, 9)
    loss = abs(own[..., None] - ranks)
    outside = (abs(cube[..., None] - ranks).sum(axis=1) - loss) / 7
    excess = loss - outside
    result = {k: [] for k in SHARED}
    for start in range(0, n_trials, 250):
        b = min(250, n_trials - start)
        if finite:
            q = rng.random((b, len(cube))).argsort(axis=1)[:, :90]
        else:
            q = rng.integers(len(cube), size=(b, 90))
        # Common case-specific departures from LLM consensus, plus heterogeneous
        # difficulty and independent physician noise. Low latent values rank best.
        quality = center[q] + shared_sd * rng.normal(size=(b, 90, 8))
        difficulty = rng.choice([0.7, 1.0, 1.3], size=(b, 90, 1, 1))
        latent = (quality[:, :, None, :] + panel
                  + reader_sd * difficulty * rng.normal(size=(b, 90, 3, 8)))
        h = latent.argsort(axis=-1).argsort(axis=-1) + 1
        gap = h - own[q, None, :]
        # The pooled signed gap contains exactly zero information about humans.
        assert np.all(gap.sum(axis=-1) == (36 - own[q].sum(axis=-1))[..., None])
        error = excess[q[:, :, None, None], np.arange(8), h - 1].mean(axis=-1)
        y = np.concatenate([error[..., None], gap], axis=-1)
        # Pairwise Spearman rho averaged over the three pairs, then over cases.
        x = h[:, :max(SHARED)] - 4.5
        rho = (x * np.roll(x, 1, axis=2)).sum(axis=-1).mean(axis=-1) / 42
        for k in SHARED:
            n = 90 - 2*k
            # Random question order makes the round-robin solo assignments random.
            # Shared cases are each reviewed by all three; each gets 30-k solos.
            solo = np.arange(k, n)
            assert np.all(np.bincount(solo % 3) == 30 - k)
            scores = np.concatenate([y[:, :k].mean(axis=2), y[:, solo, solo % 3]], axis=1)
            assert scores.shape == (b, n, 9)
            result[k].append((scores.mean(axis=1), scores.std(axis=1, ddof=1)/np.sqrt(n),
                              rho[:, :k].mean(axis=1) if k else np.zeros(b)))
    return {k: tuple(np.concatenate(parts) for parts in zip(*batches))
            for k, batches in result.items()}


def sensitivity(means, se, n, effects, alpha):
    # Center separately by endpoint. Positive detection requires the lower end
    # of a two-sided (1-alpha) CI to exceed zero, not significance in either direction.
    residual = means - means.mean(axis=0)
    margin = critical(n, alpha) * se
    threshold = margin - residual
    metrics = {
        "null_two_sided": (abs(residual) > margin).mean(axis=0),
        "mde_80": np.quantile(threshold, 0.80, axis=0),
        "mde_90": np.quantile(threshold, 0.90, axis=0),
    }
    for effect in effects:
        metrics[f"power_{effect:.2f}"] = (threshold < effect).mean(axis=0)
    return metrics


def summarize(stats, k, names):
    means, se, rho = stats
    n = 90 - 2*k
    pooled = sensitivity(means[:, 0], se[:, 0], n, POOLED_EFFECTS, 0.05)
    signed = sensitivity(means[:, 1:], se[:, 1:], n, MODEL_EFFECTS, 0.05 / 8)
    single = sensitivity(means[:, 1:], se[:, 1:], n, MODEL_EFFECTS, 0.05)
    out = {
        "distinct_cases": n, "solo_per_reviewer": 30-k,
        "excess_absolute_error": pooled,
        "signed_gap_bonferroni_median": {key: np.median(v) for key, v in signed.items()},
        "signed_gap_unadjusted_median": {key: np.median(v) for key, v in single.items()},
        "signed_gap_bonferroni": {name: {key: v[j] for key, v in signed.items()}
                                   for j, name in enumerate(names)},
    }
    if k:
        out["agreement"] = {"mean_rho": rho.mean(), "sd_of_estimate": rho.std(ddof=1),
                            "p025": np.quantile(rho, .025), "p975": np.quantile(rho, .975)}
    return out


def rounded(x):
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, (float, np.floating)):
        return round(float(x), 5)
    return x


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--trials", type=int, default=10_000)
    parser.add_argument("--output", type=Path, help="Optional JSON output; otherwise print summary only")
    args = parser.parse_args()
    assert args.trials >= 100
    cohort = json.loads(IDS.read_text())
    assert [len(cohort[s]) for s in ("real_pocqi", "medsp1000")] == [91, 96]
    panel = np.random.default_rng(SEED).normal(scale=PANEL_SD, size=(3, 8))
    panel -= panel.mean(axis=0)
    result = {"trials": args.trials, "seed": SEED, "numpy": np.__version__,
              "cohort_sha256": hashlib.sha256(IDS.read_bytes()).hexdigest(),
              "scenarios_shared_and_individual_sd": SCENARIOS, "panel_sd": PANEL_SD}
    print("Study | draw | agreement | shared | pooled power .1/.2/.3 | pooled MDE80/90 | "
          "median adjusted per-model power .25/.5/1 | MDE80/90 | rho/SD | pooled null")
    for i, study in enumerate(("real_pocqi", "medsp1000")):
        names, cube = load(study, cohort[study])
        if i == 0:
            panel_names = names
        assert panel_names == names
        result[study] = {"pooled_signed_gap_fixed": (4.5 - cube.diagonal(axis1=1,axis2=2).mean())}
        for finite, draw in enumerate(("bootstrap", "finite_bank")):
            result[study][draw] = {}
            for scenario in SCENARIOS:
                rng = np.random.default_rng([SEED, i, finite, 3])
                stats = trial_stats(cube, panel, rng, args.trials, scenario, finite)
                rows = result[study][draw][scenario] = {}
                for k in SHARED:
                    row = rows[k] = summarize(stats[k], k, names)
                    p, m = row["excess_absolute_error"], row["signed_gap_bonferroni_median"]
                    def line(d):
                        return " ".join(f"{v:.3f}" for key,v in d.items() if key.startswith("power")) + \
                            f" | {d['mde_80']:.3f} {d['mde_90']:.3f}"
                    r = row.get("agreement")
                    agree = f"{r['mean_rho']:.3f} {r['sd_of_estimate']:.3f}" if r else "—"
                    print(study, draw, scenario, k, line(p), "|", line(m), "|", agree, "|",
                          round(float(p["null_two_sided"]), 4), flush=True)
    if args.output:
        args.output.write_text(json.dumps(rounded(result), indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
