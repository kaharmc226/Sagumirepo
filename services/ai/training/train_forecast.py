"""Offline Data Science pipeline & LightGBM tree exporter for Sagumi stock forecasting (DS-01..06).

Run from `services/ai/` using an environment with pandas & lightgbm (e.g. local Python / Colab):
    python -m training.train_forecast

Outputs:
    - data/processed/sagumi_clean_harian.csv
    - data/processed/sagumi_clean_mingguan.csv
    - models/stock_forecast_lgbm.json  (pure-JSON tree dump for zero-dependency FastAPI inference)
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd

SERVICE_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = SERVICE_ROOT / "data" / "raw"
PROCESSED_DIR = SERVICE_ROOT / "data" / "processed"
MODELS_DIR = SERVICE_ROOT / "models"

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
FLAG_COLS = [
    "flag_ramadan",
    "flag_pra_idul_fitri",
    "flag_idul_fitri",
    "flag_idul_adha",
    "flag_acara_bi",
]
FEATURE_NAMES = (
    [f"prod_{i}" for i in range(len(DS_NAMES))]
    + [f"dow_{d}" for d in range(7)]
    + ["is_weekend", "bulan"]
    + FLAG_COLS
)

VAL_START = pd.Timestamp("2026-07-01")
TEST_START = pd.Timestamp("2026-10-01")
END_EXCL = pd.Timestamp("2027-01-01")


def _clean_and_export_datasets() -> tuple[pd.DataFrame, pd.DataFrame]:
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
    return df_sagumi, df_mingguan


def _build_feature_matrix(df: pd.DataFrame) -> np.ndarray:
    """Build deterministic calendar + product design matrix matching runtime inference."""
    prod_idx = {name: i for i, name in enumerate(DS_NAMES)}
    n = len(df)
    X = np.zeros((n, len(FEATURE_NAMES)), dtype=float)

    p_indices = df["nama_produk"].map(prod_idx).to_numpy()
    dows = df["tanggal"].dt.dayofweek.to_numpy()

    X[np.arange(n), p_indices] = 1.0
    X[np.arange(n), len(DS_NAMES) + dows] = 1.0

    col_offset = len(DS_NAMES) + 7
    X[:, col_offset] = (dows >= 5).astype(float)
    X[:, col_offset + 1] = df["tanggal"].dt.month.to_numpy(dtype=float)

    for j, flag in enumerate(FLAG_COLS):
        X[:, col_offset + 2 + j] = df[flag].astype(float).to_numpy()

    return X


def _make_lgbm_model() -> lgb.LGBMRegressor:
    return lgb.LGBMRegressor(
        n_estimators=400,
        learning_rate=0.03,
        num_leaves=15,
        min_child_samples=20,
        subsample=0.8,
        subsample_freq=1,
        colsample_bytree=0.8,
        random_state=42,
        verbose=-1,
    )


def _mase_scale(Y_hist: pd.DataFrame) -> float:
    diffs = [(Y_hist[p] - Y_hist[p].shift(7)).abs().dropna() for p in DS_NAMES]
    return float(pd.concat(diffs).mean())


def _eval_reg(y: np.ndarray, yhat: np.ndarray, scale: float) -> dict[str, float]:
    e = y - yhat
    mae = float(np.mean(np.abs(e)))
    return {
        "mae": round(mae, 3),
        "rmse": round(float(np.sqrt(np.mean(e**2))), 3),
        "wape_pct": round(float(100.0 * np.sum(np.abs(e)) / np.sum(y)), 3),
        "mase": round(mae / scale, 3),
    }


def _seasonal_naive_predictions(Y_hist: pd.DataFrame, eval_df: pd.DataFrame) -> np.ndarray:
    last: dict[tuple[str, int], float] = {}
    for p in DS_NAMES:
        s = Y_hist[p].dropna()
        for d in range(7):
            sd = s[s.index.dayofweek == d]
            last[(p, d)] = float(sd.iloc[-1]) if len(sd) else 0.0
    return np.array(
        [last[(p, t.dayofweek)] for p, t in zip(eval_df["nama_produk"], eval_df["tanggal"])],
        dtype=float,
    )


def _compute_seasonal_naive_by_dow(df: pd.DataFrame) -> dict[str, dict[str, float]]:
    """Compute recent 8-week median/last-known weekday demand per product for runtime baseline."""
    recorded = df[df["y_tercatat"].notna()].copy()
    recorded["dow"] = recorded["tanggal"].dt.dayofweek
    out: dict[str, dict[str, float]] = {}
    for p in DS_NAMES:
        sub = recorded[recorded["nama_produk"] == p]
        overall_mean = float(sub["y_tercatat"].mean()) if len(sub) else 0.0
        dow_map: dict[str, float] = {}
        for d in range(7):
            sd = sub[sub["dow"] == d].sort_values("tanggal")["y_tercatat"].tail(8)
            dow_map[str(d)] = round(float(sd.mean()) if len(sd) else overall_mean, 3)
        out[p] = dow_map
    return out


def _compact_tree(node: dict[str, Any]) -> dict[str, Any]:
    """Strip unused metadata from LightGBM tree_structure so the JSON artifact stays tiny."""
    if "leaf_value" in node:
        return {"v": round(float(node["leaf_value"]), 8)}
    return {
        "f": int(node["split_feature"]),
        "t": round(float(node["threshold"]), 8),
        "dl": bool(node.get("default_left", True)),
        "l": _compact_tree(node["left_child"]),
        "r": _compact_tree(node["right_child"]),
    }


def _predict_compact_trees(trees: list[dict[str, Any]], X: np.ndarray) -> np.ndarray:
    """Pure-Python LightGBM tree evaluator (no lightgbm dependency at inference time)."""
    preds = np.zeros(X.shape[0], dtype=float)
    for idx in range(X.shape[0]):
        row = X[idx]
        total = 0.0
        for tree in trees:
            node = tree
            while "v" not in node:
                val = float(row[node["f"]])
                if val <= node["t"]:
                    node = node["l"]
                else:
                    node = node["r"]
            total += node["v"]
        preds[idx] = total
    return preds


def train_and_export() -> Path:
    df_sagumi, _ = _clean_and_export_datasets()

    # Pivot matrix for MASE scaling & Seasonal Naive
    Y = df_sagumi.pivot(index="tanggal", columns="nama_produk", values="y_tercatat")[DS_NAMES].sort_index()

    # 1. Hold-out evaluation (Val: Jul-Sep 2026, Test: Oct-Dec 2026) without faktor_acara_rata2
    val_df = df_sagumi[(df_sagumi["tanggal"] >= VAL_START) & (df_sagumi["tanggal"] < TEST_START)]
    val_obs = val_df[val_df["y_tercatat"].notna()]
    tr_val = df_sagumi[(df_sagumi["tanggal"] < VAL_START) & (df_sagumi["y_tercatat"].notna())]

    m_val = _make_lgbm_model().fit(_build_feature_matrix(tr_val), tr_val["y_tercatat"].to_numpy(dtype=float))
    yhat_val = np.clip(m_val.predict(_build_feature_matrix(val_obs)), 0.0, None)
    sn_val = _seasonal_naive_predictions(Y[Y.index < VAL_START], val_obs)
    scale_val = _mase_scale(Y[Y.index < VAL_START])

    test_df = df_sagumi[(df_sagumi["tanggal"] >= TEST_START) & (df_sagumi["tanggal"] < END_EXCL)]
    test_obs = test_df[test_df["y_tercatat"].notna()]
    tr_test = df_sagumi[(df_sagumi["tanggal"] < TEST_START) & (df_sagumi["y_tercatat"].notna())]

    m_test = _make_lgbm_model().fit(_build_feature_matrix(tr_test), tr_test["y_tercatat"].to_numpy(dtype=float))
    yhat_test = np.clip(m_test.predict(_build_feature_matrix(test_obs)), 0.0, None)
    sn_test = _seasonal_naive_predictions(Y[Y.index < TEST_START], test_obs)
    scale_test = _mase_scale(Y[Y.index < TEST_START])

    metrics = {
        "daily_validation_jul_sep_2026": {
            "lightgbm_calendar_pure": _eval_reg(val_obs["y_tercatat"].to_numpy(dtype=float), yhat_val, scale_val),
            "seasonal_naive_m7": _eval_reg(val_obs["y_tercatat"].to_numpy(dtype=float), sn_val, scale_val),
        },
        "daily_holdout_test_oct_dec_2026": {
            "lightgbm_calendar_pure": _eval_reg(test_obs["y_tercatat"].to_numpy(dtype=float), yhat_test, scale_test),
            "seasonal_naive_m7": _eval_reg(test_obs["y_tercatat"].to_numpy(dtype=float), sn_test, scale_test),
        },
        "weekly_rolling_origin_2026_notebook_ref": {
            "winner": "SARIMAX(1,0,0) + exog event",
            "quarters_won_vs_seasonal_naive": "4/4",
            "pooled_mae_target_b": 154.3,
            "baseline_mae_target_b": 210.2,
            "avg_mae_reduction_pct": 28.0,
        },
    }

    # 2. Final model fit on all recorded observations
    full_obs = df_sagumi[df_sagumi["y_tercatat"].notna()].reset_index(drop=True)
    X_full = _build_feature_matrix(full_obs)
    y_full = full_obs["y_tercatat"].to_numpy(dtype=float)
    final_model = _make_lgbm_model().fit(X_full, y_full)

    dumped = final_model.booster_.dump_model()
    compact_trees = [_compact_tree(t["tree_structure"]) for t in dumped["tree_info"]]

    # Verify pure-Python evaluator matches LightGBM Booster.predict() exactly
    lgbm_preds = final_model.predict(X_full[:200])
    py_preds = _predict_compact_trees(compact_trees, X_full[:200])
    max_abs_diff = float(np.max(np.abs(lgbm_preds - py_preds)))
    if max_abs_diff >= 1e-5:
        raise RuntimeError(f"Pure-Python evaluator mismatch: max_abs_diff={max_abs_diff}")

    sn_by_dow = _compute_seasonal_naive_by_dow(df_sagumi)
    products_payload = []
    for item in PRODUCT_CATALOG:
        products_payload.append(
            {
                **item,
                "seasonal_naive_by_dow": sn_by_dow[item["ds_name"]],
            }
        )

    artifact = {
        "model_name": "lightgbm_calendar_l2",
        "baseline_model": "seasonal_naive_m7",
        "safety_buffer_ratio": 0.15,
        "dataset_note": "Trained on anonymized synthetic daily sales v2 (2025-01-01..2026-12-31, pure calendar/event flags without faktor_acara_rata2).",
        "feature_names": FEATURE_NAMES,
        "products": products_payload,
        "metrics": metrics,
        "num_trees": len(compact_trees),
        "trees": compact_trees,
    }

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = MODELS_DIR / "stock_forecast_lgbm.json"
    out_path.write_text(json.dumps(artifact, separators=(",", ":")), encoding="utf-8")

    print(f"Exported clean CSVs to {PROCESSED_DIR}")
    print(f"Exported LightGBM tree artifact to {out_path} ({out_path.stat().st_size:,} bytes, {len(compact_trees)} trees)")
    print(f"Pure-Python evaluator parity check: max_abs_diff={max_abs_diff:.2e}")
    print("Hold-out Test (Oct-Dec 2026):", json.dumps(metrics["daily_holdout_test_oct_dec_2026"], indent=2))
    return out_path


if __name__ == "__main__":
    train_and_export()

