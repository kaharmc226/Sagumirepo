"""Offline Data Science pipeline for Sagumi stock forecasting v2 (DS-09).

Model v2 = Poisson GLM (log link): Base Demand (product x weekday) x calibrated Event-Phase Lift.
Event phases are derived from the planned calendar (`sagumi_kalender_harian.csv`) with realistic
windows (e.g. 7-day exhibition prep + exhibition days, H-14..H-1 pre-Lebaran ramp, H0..H+3 Lebaran
holiday dip, H-7..H-1 pre-Idul Adha) and a *dominant-phase* encoding (one active phase per day) so
overlapping events do not multiply unrealistically. See `training/FORECAST_MODEL_HISTORY.md`.

Run from `services/ai/` with an offline environment that has pandas + scikit-learn
(lightgbm is optional and only used to re-compute the v1 comparison metrics):
    python -m training.train_forecast

Outputs:
    - data/processed/sagumi_clean_harian.csv
    - data/processed/sagumi_clean_mingguan.csv
    - models/stock_forecast_glm.json  (coefficient table for zero-dependency FastAPI inference)
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.linear_model import PoissonRegressor

SERVICE_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = SERVICE_ROOT / "data" / "raw"
PROCESSED_DIR = SERVICE_ROOT / "data" / "processed"
MODELS_DIR = SERVICE_ROOT / "models"
ARTIFACT_NAME = "stock_forecast_glm.json"
MODEL_NAME = "poisson_glm_event_phase_v2"

# Canonical product mapping: DS dataset name -> Supabase DB (id, name) from apps/api/db/seed.sql
PRODUCT_CATALOG: list[dict[str, str]] = [
    {
        "ds_name": "Biskuit Sagu Cokelat",
        "product_id": "19ffbcc1-bf2f-4407-b11f-a07126aa0ed4",
        "product_name": "Biskuit Sagu Cokelat",
    },
    {
        "ds_name": "Crispy Kukis Brownies Sagu",
        "product_id": "7d398a14-2ca5-4560-9ab0-c07e5548e2a1",
        "product_name": "Crispy Brownies Sagu",
    },
    {
        "ds_name": "Chips Sagu Daun Kelor",
        "product_id": "adbf5138-3b0f-4240-85e3-2b087fc87cfe",
        "product_name": "Chips Sagu Daun Kelor",
    },
    {
        "ds_name": "Biskuit Sagu Mete",
        "product_id": "76409f60-788d-4d6a-bc86-e6279d9eb937",
        "product_name": "Biskuit Sagu Mete",
    },
    {
        "ds_name": "TengTeng Cokelat Mete",
        "product_id": "1ac7a9f9-dba3-4b84-8f12-7c024c1d1d3b",
        "product_name": "Teng-Teng Cokelat Mete",
    },
]
DS_NAMES = [item["ds_name"] for item in PRODUCT_CATALOG]
N_PROD = len(DS_NAMES)

# --------------------------------------------------------------------------------------------
# Event phases (realistic windows) — label_id: human readable label for the Owner UI
# --------------------------------------------------------------------------------------------
PHASE_LABELS: dict[str, str] = {
    "ramadan_reguler": "Ramadan (hari biasa)",
    "pra_lebaran_awal": "Persiapan Lebaran (H-14 s.d. H-8)",
    "pra_lebaran_puncak": "Puncak persiapan Lebaran (H-7 s.d. H-1)",
    "lebaran_libur": "Libur Lebaran (H s.d. H+3)",
    "pasca_lebaran": "Pemulihan setelah Lebaran (H+4 s.d. H+7)",
    "pra_adha": "Menjelang Idul Adha (H-7 s.d. H-1)",
    "adha_libur": "Libur Idul Adha (H s.d. H+2)",
    "pasca_adha": "Pemulihan setelah Idul Adha (H+3 s.d. H+5)",
    "acara_persiapan": "Persiapan pameran (H-7)",
    "acara_hari_h": "Hari pameran",
}
PHASES = list(PHASE_LABELS)
# Dominant-phase priority: holiday dips > pre-Lebaran > exhibition > pre-Adha > prep > Ramadan
PHASE_PRIORITY = [
    "lebaran_libur",
    "pasca_lebaran",
    "adha_libur",
    "pasca_adha",
    "pra_lebaran_puncak",
    "pra_lebaran_awal",
    "acara_hari_h",
    "pra_adha",
    "acara_persiapan",
    "ramadan_reguler",
]
# Per-product lift is only learned for "demand-up" phases with enough observations;
# holiday/recovery phases share one pooled lift across products (too few observed days).
PER_PRODUCT_PHASES = [
    "ramadan_reguler",
    "pra_lebaran_awal",
    "pra_lebaran_puncak",
    "pra_adha",
    "acara_persiapan",
    "acara_hari_h",
]
# Phases whose estimate is not trustworthy (only 3 observed dates); served as neutral (x1.0)
NEUTRALIZED_PHASES = ["pasca_lebaran"]
INTERACTION_SCALE = 0.25  # < 1 => stronger ridge shrinkage of per-product deviations
GLM_ALPHA = 1e-2

# Owner-facing simulation scenarios: windows are [start_day, end_day) offsets from start_date.
SCENARIOS: dict[str, dict[str, Any]] = {
    "normal": {
        "label": "Hari Biasa",
        "windows": [],
    },
    "pameran_bi": {
        "label": "Pameran / Acara BI",
        "windows": [["acara_persiapan", 0, 7], ["acara_hari_h", 7, 12]],
    },
    "awal_ramadan": {
        "label": "Mulai Ramadan",
        "windows": [
            ["ramadan_reguler", 0, 16],
            ["pra_lebaran_awal", 16, 23],
            ["pra_lebaran_puncak", 23, 30],
            ["lebaran_libur", 30, 34],
            ["pasca_lebaran", 34, 38],
        ],
    },
    "menjelang_lebaran": {
        "label": "Menjelang Lebaran (H-14)",
        "windows": [
            ["pra_lebaran_awal", 0, 7],
            ["pra_lebaran_puncak", 7, 14],
            ["lebaran_libur", 14, 18],
            ["pasca_lebaran", 18, 22],
        ],
    },
    "menjelang_idul_adha": {
        "label": "Menjelang Idul Adha (H-7)",
        "windows": [["pra_adha", 0, 7], ["adha_libur", 7, 10], ["pasca_adha", 10, 13]],
    },
}
# Backward-compatible aliases for v1 `event_mode` values
LEGACY_EVENT_ALIASES = {
    "ramadan": "awal_ramadan",
    "pra_idul_fitri": "menjelang_lebaran",
    "idul_fitri": "menjelang_lebaran",
    "idul_adha": "menjelang_idul_adha",
    "acara_bi": "pameran_bi",
}

VAL_START = pd.Timestamp("2026-07-01")
TEST_START = pd.Timestamp("2026-10-01")
END_EXCL = pd.Timestamp("2027-01-01")


# --------------------------------------------------------------------------------------------
# Data cleaning (unchanged from v1)
# --------------------------------------------------------------------------------------------
def _clean_and_export_datasets() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Load raw CSVs, build daily & weekly cleaned datasets, and export to data/processed/."""
    realistis_path = RAW_DIR / "sagumi_harian_realistis.csv"
    kalender_path = RAW_DIR / "sagumi_kalender_harian.csv"
    if not realistis_path.exists() or not kalender_path.exists():
        raise FileNotFoundError(
            f"Raw datasets not found in {RAW_DIR}. Expected sagumi_harian_realistis.csv and sagumi_kalender_harian.csv."
        )

    df_realistis = pd.read_csv(realistis_path)
    df_kalender = pd.read_csv(kalender_path)

    df_realistis["tanggal"] = pd.to_datetime(df_realistis["tanggal"])
    df_kalender["tanggal"] = pd.to_datetime(df_kalender["tanggal"])

    df_sagumi = pd.merge(df_realistis, df_kalender, on="tanggal", how="left")
    df_sagumi["y_tercatat"] = df_sagumi["y"]
    df_sagumi["y_imputed"] = (
        df_sagumi["y"]
        .fillna(df_sagumi.groupby(["nama_produk", "hari_minggu"])["y"].transform("median"))
        .round()
        .astype(int)
    )
    df_sagumi["tahun"] = df_sagumi["tanggal"].dt.year
    df_sagumi["bulan"] = df_sagumi["tanggal"].dt.month
    df_sagumi["nama_bulan"] = df_sagumi["tanggal"].dt.strftime("%Y-%m")
    df_sagumi["is_weekend"] = df_sagumi["hari_minggu"].isin(["Sabtu", "Minggu"])
    df_sagumi = df_sagumi.sort_values(["nama_produk", "tanggal"]).reset_index(drop=True)

    df_mingguan = (
        df_sagumi.set_index("tanggal")
        .groupby("nama_produk")
        .resample("W-MON")
        .agg(
            total_tercatat=("y_tercatat", "sum"),
            total_imputed=("y_imputed", "sum"),
            jumlah_hari_tercatat=("y_tercatat", "count"),
            ada_acara_bi=("flag_acara_bi", "max"),
            ada_pra_lebaran=("flag_pra_idul_fitri", "max"),
        )
        .reset_index()
    )

    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    df_sagumi.to_csv(PROCESSED_DIR / "sagumi_clean_harian.csv", index=False)
    df_mingguan.to_csv(PROCESSED_DIR / "sagumi_clean_mingguan.csv", index=False)
    return df_sagumi, df_mingguan, df_kalender


# --------------------------------------------------------------------------------------------
# Event-phase derivation from the planned calendar
# --------------------------------------------------------------------------------------------
def _nearest_offset(t: pd.Timestamp, anchors: list[pd.Timestamp]) -> int | None:
    if not anchors:
        return None
    return min(((t - a).days for a in anchors), key=abs)


def build_phase_frame(kalender: pd.DataFrame) -> pd.DataFrame:
    """Derive realistic, mutually-exclusive event phases per calendar date.

    `flag_idul_fitri` / `flag_idul_adha` only mark the holiday itself (H0), so the surrounding
    windows are rebuilt from day offsets; exhibition prep days are taken from `label_acara`
    ("(persiapan)") because `flag_acara_bi` does not cover them.
    """
    k = kalender.sort_values("tanggal").reset_index(drop=True)
    fitri = k.loc[k["flag_idul_fitri"].astype(bool), "tanggal"].tolist()
    adha = k.loc[k["flag_idul_adha"].astype(bool), "tanggal"].tolist()
    labels = k["label_acara"].fillna("").astype(str)

    raw = {ph: np.zeros(len(k), dtype=bool) for ph in PHASES}
    for i, t in enumerate(k["tanggal"]):
        of = _nearest_offset(t, fitri)
        oa = _nearest_offset(t, adha)
        if bool(k.at[i, "flag_pra_idul_fitri"]):
            key = "pra_lebaran_puncak" if of is not None and -7 <= of <= -1 else "pra_lebaran_awal"
            raw[key][i] = True
        elif bool(k.at[i, "flag_ramadan"]):
            raw["ramadan_reguler"][i] = True
        if of is not None and 0 <= of <= 3:
            raw["lebaran_libur"][i] = True
        if of is not None and 4 <= of <= 7:
            raw["pasca_lebaran"][i] = True
        if oa is not None and -7 <= oa <= -1:
            raw["pra_adha"][i] = True
        if oa is not None and 0 <= oa <= 2:
            raw["adha_libur"][i] = True
        if oa is not None and 3 <= oa <= 5:
            raw["pasca_adha"][i] = True
        if bool(k.at[i, "flag_acara_bi"]):
            raw["acara_hari_h"][i] = True
        elif "persiapan" in labels[i]:
            raw["acara_persiapan"][i] = True

    out = pd.DataFrame({"tanggal": k["tanggal"]})
    taken = np.zeros(len(k), dtype=bool)
    for ph in PHASE_PRIORITY:
        on = raw[ph] & ~taken
        out[ph] = on.astype(float)
        taken |= raw[ph]
    return out


# --------------------------------------------------------------------------------------------
# Model
# --------------------------------------------------------------------------------------------
def _design_matrix(df: pd.DataFrame) -> np.ndarray:
    """[35 product x weekday one-hot] + [10 pooled phases] + [6 x 5 shrunken product x phase]."""
    n = len(df)
    pidx = df["pidx"].to_numpy()
    dow = df["tanggal"].dt.dayofweek.to_numpy()
    base = np.zeros((n, N_PROD * 7))
    base[np.arange(n), pidx * 7 + dow] = 1.0
    ph = df[PHASES].to_numpy(dtype=float)
    inter = np.zeros((n, len(PER_PRODUCT_PHASES) * N_PROD))
    for j, name in enumerate(PER_PRODUCT_PHASES):
        inter[np.arange(n), j * N_PROD + pidx] = ph[:, PHASES.index(name)] * INTERACTION_SCALE
    return np.hstack([base, ph, inter])


def _fit_glm(train: pd.DataFrame) -> PoissonRegressor:
    model = PoissonRegressor(alpha=GLM_ALPHA, max_iter=3000, tol=1e-8)
    model.fit(_design_matrix(train), train["y_tercatat"].to_numpy(dtype=float))
    return model


def _export_tables(model: PoissonRegressor) -> tuple[list[list[float]], dict[str, list[float]], dict[str, list[float]]]:
    """Collapse GLM coefficients into base_log[product][dow] and log_lift[phase][product]."""
    coef = model.coef_
    b = N_PROD * 7
    base_log = [[float(model.intercept_ + coef[p * 7 + d]) for d in range(7)] for p in range(N_PROD)]
    pooled = coef[b : b + len(PHASES)]
    inter = coef[b + len(PHASES) :].reshape(len(PER_PRODUCT_PHASES), N_PROD) * INTERACTION_SCALE
    estimated: dict[str, list[float]] = {}
    for j, ph in enumerate(PHASES):
        row = [float(pooled[j])] * N_PROD
        if ph in PER_PRODUCT_PHASES:
            k = PER_PRODUCT_PHASES.index(ph)
            row = [float(pooled[j] + inter[k, p]) for p in range(N_PROD)]
        estimated[ph] = row
    served = {ph: ([0.0] * N_PROD if ph in NEUTRALIZED_PHASES else vals) for ph, vals in estimated.items()}
    return base_log, estimated, served


# --------------------------------------------------------------------------------------------
# Evaluation helpers
# --------------------------------------------------------------------------------------------
def _mase_scale(hist: pd.DataFrame) -> float:
    Y = hist.pivot(index="tanggal", columns="nama_produk", values="y_tercatat")[DS_NAMES].sort_index()
    return float(pd.concat([(Y[p] - Y[p].shift(7)).abs().dropna() for p in DS_NAMES]).mean())


def _eval(ev: pd.DataFrame, yhat: np.ndarray, scale: float) -> dict[str, float]:
    y = ev["y_tercatat"].to_numpy(dtype=float)
    e = y - yhat
    weekly = (
        ev.assign(yhat=yhat, wk=ev["tanggal"].dt.to_period("W"))
        .groupby(["nama_produk", "wk"])[["y_tercatat", "yhat"]]
        .sum()
    )
    mae = float(np.mean(np.abs(e)))
    out = {
        "mae": mae,
        "rmse": float(np.sqrt(np.mean(e**2))),
        "wape_pct": float(100.0 * np.abs(e).sum() / y.sum()),
        "weekly_wape_pct": float(100.0 * (weekly["y_tercatat"] - weekly["yhat"]).abs().sum() / weekly["y_tercatat"].sum()),
        "bias_pct": float(100.0 * (yhat.sum() - y.sum()) / y.sum()),
        "mase": mae / scale,
    }
    event_mask = ev[PHASES].sum(axis=1).to_numpy() > 0
    if event_mask.any():
        out["event_days_wape_pct"] = float(100.0 * np.abs(e[event_mask]).sum() / y[event_mask].sum())
    return {k: round(v, 3) for k, v in out.items()}


def _seasonal_naive(hist: pd.DataFrame, ev: pd.DataFrame) -> np.ndarray:
    last: dict[tuple[str, int], float] = {}
    for p in DS_NAMES:
        s = hist[hist["nama_produk"] == p].sort_values("tanggal")
        for d in range(7):
            sd = s[s["tanggal"].dt.dayofweek == d]
            last[(p, d)] = float(sd["y_tercatat"].iloc[-1]) if len(sd) else 0.0
    return np.array([last[(p, t.dayofweek)] for p, t in zip(ev["nama_produk"], ev["tanggal"])], dtype=float)


def _v1_lightgbm_predictions(train: pd.DataFrame, ev: pd.DataFrame) -> np.ndarray | None:
    """Re-create the v1 LightGBM (bulan + raw flags) for comparison only; optional dependency."""
    try:
        import lightgbm as lgb  # noqa: PLC0415
    except ImportError:
        return None
    flags = ["flag_ramadan", "flag_pra_idul_fitri", "flag_idul_fitri", "flag_idul_adha", "flag_acara_bi"]

    def X(d: pd.DataFrame) -> np.ndarray:
        n = len(d)
        dow = d["tanggal"].dt.dayofweek.to_numpy()
        m = np.zeros((n, N_PROD + 7 + 2 + len(flags)))
        m[np.arange(n), d["pidx"].to_numpy()] = 1.0
        m[np.arange(n), N_PROD + dow] = 1.0
        m[:, N_PROD + 7] = (dow >= 5).astype(float)
        m[:, N_PROD + 8] = d["tanggal"].dt.month.to_numpy(dtype=float)
        for j, f in enumerate(flags):
            m[:, N_PROD + 9 + j] = d[f].astype(float).to_numpy()
        return m

    model = lgb.LGBMRegressor(
        n_estimators=400, learning_rate=0.03, num_leaves=15, min_child_samples=20,
        subsample=0.8, subsample_freq=1, colsample_bytree=0.8, random_state=42, verbose=-1,
    )
    model.fit(X(train), train["y_tercatat"].to_numpy(dtype=float))
    return np.clip(model.predict(X(ev)), 0.0, None)


def _evaluate_split(obs: pd.DataFrame, full: pd.DataFrame, start: pd.Timestamp, end: pd.Timestamp) -> dict[str, Any]:
    train = obs[obs["tanggal"] < start]
    ev = obs[(obs["tanggal"] >= start) & (obs["tanggal"] < end)]
    scale = _mase_scale(full[full["tanggal"] < start])
    res = {
        MODEL_NAME: _eval(ev, _fit_glm(train).predict(_design_matrix(ev)), scale),
        "seasonal_naive_m7": _eval(ev, _seasonal_naive(train, ev), scale),
    }
    v1 = _v1_lightgbm_predictions(train, ev)
    if v1 is not None:
        res["v1_lightgbm_calendar_l2"] = _eval(ev, v1, scale)
    return res


def _seasonal_naive_by_dow(df: pd.DataFrame) -> dict[str, dict[str, float]]:
    recorded = df[df["y_tercatat"].notna()].copy()
    recorded["dow"] = recorded["tanggal"].dt.dayofweek
    out: dict[str, dict[str, float]] = {}
    for p in DS_NAMES:
        sub = recorded[recorded["nama_produk"] == p]
        overall_mean = float(sub["y_tercatat"].mean()) if len(sub) else 0.0
        out[p] = {}
        for d in range(7):
            sd = sub[sub["dow"] == d].sort_values("tanggal")["y_tercatat"].tail(8)
            out[p][str(d)] = round(float(sd.mean()) if len(sd) else overall_mean, 3)
    return out


def _simulate_total(base_log: list[list[float]], log_lift: dict[str, list[float]], start: pd.Timestamp, days: int, scenario: str) -> float:
    windows = SCENARIOS[scenario]["windows"]
    total = 0.0
    for i in range(days):
        t = start + pd.Timedelta(days=i)
        active = next((ph for ph, s, e in windows if s <= i < e), None)
        for p in range(N_PROD):
            z = base_log[p][t.dayofweek] + (log_lift[active][p] if active else 0.0)
            total += math.exp(z)
    return total


# --------------------------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------------------------
def train_and_export() -> Path:
    df_sagumi, _, df_kalender = _clean_and_export_datasets()
    phases = build_phase_frame(df_kalender)
    df = df_sagumi.merge(phases, on="tanggal", how="left")
    df["pidx"] = df["nama_produk"].map({p: i for i, p in enumerate(DS_NAMES)})
    obs = df[df["y_tercatat"].notna()].reset_index(drop=True)

    # 1. Honest time-based evaluation
    metrics: dict[str, Any] = {
        "primary_metric": "weekly_wape_pct",
        "daily_validation_jul_sep_2026": _evaluate_split(obs, df, VAL_START, TEST_START),
        "daily_holdout_test_oct_dec_2026": _evaluate_split(obs, df, TEST_START, END_EXCL),
        "rolling_origin_quarterly_2026_weekly_wape_pct": {},
    }
    for q_start in pd.date_range("2026-01-01", periods=4, freq="QS"):
        q_end = q_start + pd.offsets.QuarterBegin(1, startingMonth=1)
        split = _evaluate_split(obs, df, q_start, q_end)
        metrics["rolling_origin_quarterly_2026_weekly_wape_pct"][str(q_start.date())] = {
            k: v["weekly_wape_pct"] for k, v in split.items()
        }

    # 2. Final fit on all recorded observations
    final_model = _fit_glm(obs)
    base_log, estimated_log_lift, served_log_lift = _export_tables(final_model)

    # Parity check: collapsed tables reproduce sklearn predictions exactly
    sample = obs.iloc[:500]
    sk_pred = final_model.predict(_design_matrix(sample))
    tbl_pred = np.array(
        [
            math.exp(base_log[p][t.dayofweek] + sum(estimated_log_lift[ph][p] * row[ph] for ph in PHASES))
            for p, t, (_, row) in zip(sample["pidx"], sample["tanggal"], sample[PHASES].iterrows())
        ]
    )
    max_abs_diff = float(np.max(np.abs(sk_pred - tbl_pred)))
    if max_abs_diff >= 1e-6:
        raise RuntimeError(f"Coefficient-table evaluator mismatch: max_abs_diff={max_abs_diff}")

    # 3. Cross-month simulation sanity check (ratio vs normal must not depend on the month)
    sim: dict[str, dict[str, dict[str, float]]] = {}
    for days in (7, 30):
        sim[f"{days}d"] = {}
        for sc in SCENARIOS:
            sim[f"{days}d"][sc] = {
                m.strftime("%b"): round(_simulate_total(base_log, served_log_lift, m, days, sc), 1)
                for m in pd.date_range("2027-01-01", periods=12, freq="MS")
            }

    sn_by_dow = _seasonal_naive_by_dow(df_sagumi)
    artifact = {
        "model_name": MODEL_NAME,
        "model_version": 2,
        "baseline_model": "normal_scenario_same_model",
        "safety_buffer_ratio": 0.15,
        "dataset_note": (
            "Trained on anonymized synthetic daily sales (2025-01-01..2026-12-31). Base demand = product x weekday; "
            "event lift = calibrated Poisson GLM per realistic event phase (dominant-phase encoding)."
        ),
        "phases": PHASES,
        "phase_labels": PHASE_LABELS,
        "neutralized_phases": NEUTRALIZED_PHASES,
        "scenarios": SCENARIOS,
        "legacy_event_aliases": LEGACY_EVENT_ALIASES,
        "products": [
            {
                **item,
                "base_log": [round(v, 8) for v in base_log[i]],
                "seasonal_naive_by_dow": sn_by_dow[item["ds_name"]],
            }
            for i, item in enumerate(PRODUCT_CATALOG)
        ],
        "log_lift": {ph: [round(v, 8) for v in vals] for ph, vals in served_log_lift.items()},
        "estimated_lift": {ph: [round(math.exp(v), 3) for v in vals] for ph, vals in estimated_log_lift.items()},
        "metrics": metrics,
        "simulation_check_total_units": sim,
    }

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = MODELS_DIR / ARTIFACT_NAME
    out_path.write_text(json.dumps(artifact, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"Exported clean CSVs to {PROCESSED_DIR}")
    print(f"Exported {MODEL_NAME} artifact to {out_path} ({out_path.stat().st_size:,} bytes)")
    print(f"Coefficient-table parity check: max_abs_diff={max_abs_diff:.2e}")
    print("Validation (Jul-Sep 2026):", json.dumps(metrics["daily_validation_jul_sep_2026"], indent=1))
    print("Hold-out Test (Oct-Dec 2026):", json.dumps(metrics["daily_holdout_test_oct_dec_2026"], indent=1))
    print("Rolling-origin weekly WAPE:", json.dumps(metrics["rolling_origin_quarterly_2026_weekly_wape_pct"], indent=1))
    print("Estimated lift (x):")
    for ph in PHASES:
        print(f"  {ph:20s}", artifact["estimated_lift"][ph], "(served neutral)" if ph in NEUTRALIZED_PHASES else "")
    for key, table in sim.items():
        normal = table["normal"]
        print(f"Simulation {key} ratio vs normal (Jan..Dec):")
        for sc, vals in table.items():
            ratios = [vals[m] / normal[m] for m in vals]
            print(f"  {sc:22s} min={min(ratios):.2f} max={max(ratios):.2f} total_jan={vals['Jan']:.0f}")
    return out_path


if __name__ == "__main__":
    train_and_export()
