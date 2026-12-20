"""Unit tests for complaint sentiment/urgency dataset, training, and inference (AI-11)."""

from __future__ import annotations

import csv
import tempfile
import unittest
from collections import Counter
from pathlib import Path

from training.preprocess import normalize_indonesian_text
from training.train_intent import DEFAULT_DATASET_PATH as INTENT_DATASET_PATH
from training.train_sentiment import (
    DEFAULT_DATASET_PATH,
    VALID_SENTIMENTS,
    load_dataset,
    train_and_save_sentiment_model,
)


class ComplaintSentimentPipelineTests(unittest.TestCase):
    def test_dataset_includes_all_60_intent_v1_keluhan_rows(self) -> None:
        with INTENT_DATASET_PATH.open("r", encoding="utf-8", newline="") as handle:
            expected_keluhan = {
                normalize_indonesian_text(row["text"])
                for row in csv.DictReader(handle)
                if (row.get("intent") or "").strip() == "keluhan"
            }

        texts, labels, stats = load_dataset(
            DEFAULT_DATASET_PATH,
            source_filter="intent_v1",
            return_stats=True,
        )
        self.assertEqual(len(expected_keluhan), 60)
        self.assertEqual(len(texts), 60)
        self.assertEqual(stats["duplicates_removed"], 0)
        self.assertEqual(set(texts), expected_keluhan)
        self.assertEqual(set(labels), set(VALID_SENTIMENTS))

    def test_stage_120_subset_is_balanced_and_deduplicated(self) -> None:
        texts, labels, stats = load_dataset(
            DEFAULT_DATASET_PATH,
            source_filter="intent_v1,augmented_120",
            return_stats=True,
        )
        self.assertEqual(len(texts), 120)
        self.assertEqual(stats["duplicates_removed"], 0)
        self.assertEqual(stats["source_counts"], {"augmented_120": 60, "intent_v1": 60})
        self.assertEqual(Counter(labels), Counter({"normal": 60, "tinggi": 60}))

    def test_full_dataset_is_balanced_and_deduplicated(self) -> None:
        texts, labels, stats = load_dataset(DEFAULT_DATASET_PATH, return_stats=True)
        self.assertEqual(len(texts), 240)
        self.assertEqual(stats["duplicates_removed"], 0)
        self.assertEqual(
            stats["source_counts"],
            {"augmented_120": 60, "augmented_240": 120, "intent_v1": 60},
        )
        counts = Counter(labels)
        self.assertEqual(counts, Counter({"normal": 120, "tinggi": 120}))

    def test_baseline_holdout_training_produces_comparison_bundle(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            out_path = Path(tmp_dir) / "complaint_sentiment_test.joblib"
            bundle = train_and_save_sentiment_model(
                dataset_path=DEFAULT_DATASET_PATH,
                model_path=out_path,
                mode="baseline",
                verbose=False,
            )
            self.assertTrue(out_path.exists())
            self.assertEqual(bundle["labels"], list(VALID_SENTIMENTS))
            self.assertGreaterEqual(bundle["accuracy"], 0.75)
            self.assertGreaterEqual(bundle["macro_f1"], 0.75)
            self.assertIn("logistic_regression", bundle["comparison"])
            self.assertIn("calibrated_linear_svc", bundle["comparison"])
            self.assertIn("multinomial_nb", bundle["comparison"])

            pipeline = bundle["pipeline"]
            pred_high = pipeline.predict(
                [normalize_indonesian_text("Paket Biskuit Sagu Cokelat hancur berjamur minta refund sekarang!")]
            )[0]
            pred_normal = pipeline.predict(
                [normalize_indonesian_text("Halo kak mau tanya kok verifikasi transfer dari pagi belum update ya?")]
            )[0]
            self.assertEqual(pred_high, "tinggi")
            self.assertEqual(pred_normal, "normal")


if __name__ == "__main__":
    unittest.main()
