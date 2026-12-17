"""Train, tune, evaluate, and interactively test the Sagumi intent classifier (AI-05).

Supports:
  - `--mode baseline`: 80/20 stratified hold-out comparison of 3 baseline models
    (LogisticRegression, CalibratedClassifierCV(LinearSVC), MultinomialNB).
  - `--mode tune`: 5-fold StratifiedKFold GridSearchCV on the 80% train split only,
    followed by untouched 20% hold-out evaluation (prevents data leakage).
  - `--predict "<text>"`: classify a sample customer message with per-class scores.
"""

from __future__ import annotations

import argparse
import csv
from collections import Counter
from pathlib import Path
from typing import Any, Literal, overload

import joblib
import sklearn
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import GridSearchCV, StratifiedKFold, train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.svm import LinearSVC

from training.preprocess import normalize_indonesian_text

SERVICE_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATASET_PATH = SERVICE_ROOT / "data" / "processed" / "intent_synthetic_v1.csv"
DEFAULT_MODEL_PATH = SERVICE_ROOT / "models" / "intent_v1.joblib"
VALID_INTENTS = ("keluhan", "lain_lain", "pemesanan", "tanya_produk")


@overload
def load_dataset(
    dataset_path: Path,
    return_stats: Literal[False] = False,
) -> tuple[list[str], list[str]]: ...


@overload
def load_dataset(
    dataset_path: Path,
    return_stats: Literal[True],
) -> tuple[list[str], list[str], dict[str, int]]: ...


def load_dataset(
    dataset_path: Path,
    return_stats: bool = False,
) -> tuple[list[str], list[str]] | tuple[list[str], list[str], dict[str, int]]:
    """Load CSV, normalize text, and deduplicate normalized rows to prevent train/test leakage."""
    texts: list[str] = []
    labels: list[str] = []
    seen_normalized: set[str] = set()
    raw_valid_rows = 0
    duplicates_removed = 0

    with dataset_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            text = (row.get("text") or "").strip()
            intent = (row.get("intent") or "").strip()
            if not text or intent not in VALID_INTENTS:
                continue
            normalized = normalize_indonesian_text(text)
            if not normalized:
                continue
            raw_valid_rows += 1
            if normalized in seen_normalized:
                duplicates_removed += 1
                continue
            seen_normalized.add(normalized)
            texts.append(normalized)
            labels.append(intent)

    if len(texts) < 20:
        raise ValueError(f"Dataset too small ({len(texts)} valid rows) in {dataset_path}")

    if return_stats:
        return texts, labels, {
            "raw_valid_rows": raw_valid_rows,
            "unique_rows": len(texts),
            "duplicates_removed": duplicates_removed,
        }
    return texts, labels


def split_holdout(
    texts: list[str],
    labels: list[str],
    test_size: float = 0.2,
    random_state: int = 42,
) -> tuple[list[str], list[str], list[str], list[str]]:
    """Create a stratified train/test split before any vectorization or tuning."""
    return train_test_split(
        texts,
        labels,
        test_size=test_size,
        stratify=labels,
        random_state=random_state,
    )


def build_vectorizer(
    word_ngram: tuple[int, int] = (1, 2),
    char_ngram: tuple[int, int] = (3, 5),
) -> FeatureUnion:
    """Build combined word + character-wb TF-IDF feature extractor."""
    return FeatureUnion(
        [
            (
                "word",
                TfidfVectorizer(
                    analyzer="word",
                    ngram_range=word_ngram,
                    sublinear_tf=True,
                    min_df=1,
                ),
            ),
            (
                "char",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=char_ngram,
                    sublinear_tf=True,
                    min_df=2,
                ),
            ),
        ]
    )


def build_candidates() -> dict[str, Pipeline]:
    """Return baseline candidate pipelines for comparison."""
    return {
        "logistic_regression": Pipeline(
            [
                ("features", build_vectorizer()),
                (
                    "clf",
                    LogisticRegression(
                        class_weight="balanced",
                        C=2.0,
                        max_iter=1000,
                        random_state=42,
                    ),
                ),
            ]
        ),
        "calibrated_linear_svc": Pipeline(
            [
                ("features", build_vectorizer()),
                (
                    "clf",
                    CalibratedClassifierCV(
                        estimator=LinearSVC(class_weight="balanced", C=1.0, random_state=42),
                        cv=3,
                        method="sigmoid",
                    ),
                ),
            ]
        ),
        "multinomial_nb": Pipeline(
            [
                ("features", build_vectorizer()),
                ("clf", MultinomialNB(alpha=0.5)),
            ]
        ),
    }


def evaluate_on_holdout(
    pipeline: Pipeline,
    x_train: list[str],
    y_train: list[str],
    x_test: list[str],
    y_test: list[str],
) -> dict[str, Any]:
    """Fit pipeline on x_train only and evaluate accuracy, macro-F1, and confusion matrix on x_test."""
    pipeline.fit(x_train, y_train)
    preds = pipeline.predict(x_test)
    acc = float(accuracy_score(y_test, preds))
    macro_f1 = float(f1_score(y_test, preds, average="macro"))
    return {
        "pipeline": pipeline,
        "accuracy": round(acc, 4),
        "macro_f1": round(macro_f1, 4),
        "report": classification_report(y_test, preds, labels=list(VALID_INTENTS), digits=3),
        "confusion_matrix": confusion_matrix(y_test, preds, labels=list(VALID_INTENTS)).tolist(),
    }


def run_hyperparameter_tuning(
    x_train: list[str],
    y_train: list[str],
    x_test: list[str],
    y_test: list[str],
) -> dict[str, dict[str, Any]]:
    """Run 5-fold StratifiedKFold GridSearchCV on train split only, then score on hold-out test split."""
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    tuned_results: dict[str, dict[str, Any]] = {}

    logreg_search = GridSearchCV(
        Pipeline(
            [
                ("features", build_vectorizer()),
                (
                    "clf",
                    LogisticRegression(
                        class_weight="balanced",
                        max_iter=1000,
                        random_state=42,
                    ),
                ),
            ]
        ),
        param_grid={
            "features__word__ngram_range": [(1, 1), (1, 2)],
            "features__char__ngram_range": [(3, 4), (3, 5)],
            "clf__C": [0.5, 1.0, 2.0, 5.0],
        },
        scoring="f1_macro",
        cv=cv,
        n_jobs=-1,
    )
    logreg_search.fit(x_train, y_train)
    logreg_eval = evaluate_on_holdout(
        logreg_search.best_estimator_, x_train, y_train, x_test, y_test
    )
    logreg_eval["cv_macro_f1"] = round(float(logreg_search.best_score_), 4)
    logreg_eval["best_params"] = logreg_search.best_params_
    tuned_results["logistic_regression_tuned"] = logreg_eval

    svc_search = GridSearchCV(
        Pipeline(
            [
                ("features", build_vectorizer()),
                ("clf", LinearSVC(class_weight="balanced", random_state=42)),
            ]
        ),
        param_grid={
            "features__word__ngram_range": [(1, 1), (1, 2)],
            "features__char__ngram_range": [(3, 4), (3, 5)],
            "clf__C": [0.25, 0.5, 1.0, 2.0],
        },
        scoring="f1_macro",
        cv=cv,
        n_jobs=-1,
    )
    svc_search.fit(x_train, y_train)
    best_svc_params = svc_search.best_params_
    calibrated_svc = Pipeline(
        [
            (
                "features",
                build_vectorizer(
                    word_ngram=best_svc_params["features__word__ngram_range"],
                    char_ngram=best_svc_params["features__char__ngram_range"],
                ),
            ),
            (
                "clf",
                CalibratedClassifierCV(
                    estimator=LinearSVC(
                        class_weight="balanced",
                        C=best_svc_params["clf__C"],
                        random_state=42,
                    ),
                    cv=3,
                    method="sigmoid",
                ),
            ),
        ]
    )
    svc_eval = evaluate_on_holdout(calibrated_svc, x_train, y_train, x_test, y_test)
    svc_eval["cv_macro_f1"] = round(float(svc_search.best_score_), 4)
    svc_eval["best_params"] = best_svc_params
    tuned_results["calibrated_linear_svc_tuned"] = svc_eval

    return tuned_results


def _format_confusion_matrix(matrix: list[list[int]]) -> str:
    header = "actual \\ pred | " + " | ".join(f"{lbl:>12}" for lbl in VALID_INTENTS)
    sep = "-" * len(header)
    lines = [header, sep]
    for label, row in zip(VALID_INTENTS, matrix):
        cells = " | ".join(f"{val:>12d}" for val in row)
        lines.append(f"{label:>13} | {cells}")
    return "\n".join(lines)


def train_and_save_intent_model(
    dataset_path: Path = DEFAULT_DATASET_PATH,
    model_path: Path = DEFAULT_MODEL_PATH,
    mode: str = "baseline",
    verbose: bool = True,
) -> dict[str, Any]:
    """Train baseline or tuned models, evaluate on 20% hold-out split, and save winning bundle."""
    texts, labels, data_stats = load_dataset(dataset_path, return_stats=True)
    class_distribution = dict(sorted(Counter(labels).items()))
    x_train, x_test, y_train, y_test = split_holdout(texts, labels)

    results: dict[str, dict[str, Any]] = {}
    for name, pipeline in build_candidates().items():
        results[name] = evaluate_on_holdout(pipeline, x_train, y_train, x_test, y_test)

    if mode == "tune":
        results.update(run_hyperparameter_tuning(x_train, y_train, x_test, y_test))

    best_name, best_eval = max(
        results.items(),
        key=lambda item: (item[1]["macro_f1"], item[1]["accuracy"]),
    )
    winning_pipeline: Pipeline = best_eval["pipeline"]
    winning_pipeline.fit(texts, labels)

    model_path.parent.mkdir(parents=True, exist_ok=True)
    bundle = {
        "pipeline": winning_pipeline,
        "model_name": best_name,
        "mode": mode,
        "macro_f1": best_eval["macro_f1"],
        "accuracy": best_eval["accuracy"],
        "labels": list(VALID_INTENTS),
        "dataset_rows": len(texts),
        "holdout_size": len(x_test),
        "class_distribution": class_distribution,
        "best_params": best_eval.get("best_params"),
        "sklearn_version": sklearn.__version__,
        "comparison": {
            k: {
                "accuracy": v["accuracy"],
                "macro_f1": v["macro_f1"],
                **({"cv_macro_f1": v["cv_macro_f1"]} if "cv_macro_f1" in v else {}),
                **({"best_params": v["best_params"]} if "best_params" in v else {}),
            }
            for k, v in results.items()
        },
    }
    joblib.dump(bundle, model_path)

    if verbose:
        counts = list(class_distribution.values())
        balance_note = (
            "seimbang"
            if max(counts) == min(counts)
            else f"tidak seimbang (min={min(counts)}, max={max(counts)}, pakai class_weight='balanced')"
        )
        print(f"=== Sagumi Intent Evaluation (mode={mode}) ===")
        print(
            f"Dataset: {dataset_path.name} | unique={data_stats['unique_rows']} "
            f"(duplicates removed={data_stats['duplicates_removed']})"
        )
        print(f"Class distribution: {class_distribution} -> {balance_note}")
        print(f"Hold-out split: train={len(x_train)} (80%), test={len(x_test)} (20%)\n")

        print("| Model | Accuracy | Macro-F1 | CV Macro-F1 |")
        print("|---|---:|---:|---:|")
        for name, info in results.items():
            cv_col = f"{info['cv_macro_f1']:.4f}" if "cv_macro_f1" in info else "-"
            print(f"| `{name}` | {info['accuracy']:.4f} | {info['macro_f1']:.4f} | {cv_col} |")

        print(
            f"\nSelected model: {best_name} "
            f"(Hold-out Accuracy={best_eval['accuracy']:.4f}, Macro-F1={best_eval['macro_f1']:.4f})"
        )
        if best_eval.get("best_params"):
            print(f"Best params: {best_eval['best_params']}")
        print("\nClassification Report (Hold-out Test Set):")
        print(best_eval["report"])
        print("Confusion Matrix (Hold-out Test Set):")
        print(_format_confusion_matrix(best_eval["confusion_matrix"]))
        print(f"\nSaved model bundle to {model_path}")

    return bundle


def predict_sample(text: str, dataset_path: Path, model_path: Path) -> None:
    """Load saved bundle (or train baseline if missing) and print per-class probabilities."""
    if model_path.exists():
        bundle = joblib.load(model_path)
    else:
        print(f"Model {model_path.name} belum ada, melatih baseline terlebih dahulu...\n")
        bundle = train_and_save_intent_model(
            dataset_path=dataset_path,
            model_path=model_path,
            mode="baseline",
            verbose=False,
        )

    pipeline: Pipeline = bundle["pipeline"]
    normalized = normalize_indonesian_text(text)
    probs = pipeline.predict_proba([normalized])[0]
    scored = sorted(
        zip(pipeline.classes_, probs),
        key=lambda item: float(item[1]),
        reverse=True,
    )
    top_label, top_prob = scored[0]
    print(f"Input      : {text}")
    print(f"Normalized : {normalized}")
    print(f"Model      : {bundle.get('model_name')} ({model_path.name})")
    print(f"Prediction : {top_label} (confidence={float(top_prob):.4f})")
    print("All scores :")
    for label, score in scored:
        print(f"  - {label:<13}: {float(score):.4f}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Train, tune, and test Sagumi intent classifier")
    parser.add_argument("--mode", choices=["baseline", "tune"], default="baseline")
    parser.add_argument("--data", type=Path, default=DEFAULT_DATASET_PATH)
    parser.add_argument("--out", type=Path, default=DEFAULT_MODEL_PATH)
    parser.add_argument("--predict", type=str, default=None, help="Sample sentence to classify")
    args = parser.parse_args()

    if args.predict is not None:
        predict_sample(args.predict, dataset_path=args.data, model_path=args.out)
        return

    train_and_save_intent_model(
        dataset_path=args.data,
        model_path=args.out,
        mode=args.mode,
        verbose=True,
    )


if __name__ == "__main__":
    main()
