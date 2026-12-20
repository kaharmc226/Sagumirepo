"""Unit tests for intent dataset integrity, preprocessing, training, and inference (AI-05)."""

from __future__ import annotations

import tempfile
import unittest
from collections import Counter
from pathlib import Path

from app.services.intent_service import IntentService
from training.preprocess import normalize_indonesian_text
from training.train_intent import (
    DEFAULT_DATASET_PATH,
    VALID_INTENTS,
    load_dataset,
    train_and_save_intent_model,
)


class IntentPipelineTests(unittest.TestCase):
    def test_dataset_v1_is_balanced_and_deduplicated(self) -> None:
        texts, labels, stats = load_dataset(DEFAULT_DATASET_PATH, return_stats=True)
        self.assertGreaterEqual(len(texts), 200)
        self.assertEqual(stats["duplicates_removed"], 0)
        counts = Counter(labels)
        self.assertEqual(set(counts.keys()), set(VALID_INTENTS))
        self.assertEqual(len(set(counts.values())), 1)

    def test_preprocess_normalizes_real_product_slang_and_typos(self) -> None:
        normalized = normalize_indonesian_text("Hrg biskut sagu coklat brp ya kak??")
        self.assertEqual(normalized, "harga biskuit sagu cokelat berapa ya kak")

        normalized_brownies = normalize_indonesian_text("Crispy brownis sagu msh ada?")
        self.assertEqual(normalized_brownies, "crispy brownies sagu masih ada")

    def test_baseline_holdout_training_produces_comparison_bundle(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            out_path = Path(tmp_dir) / "intent_test.joblib"
            bundle = train_and_save_intent_model(
                dataset_path=DEFAULT_DATASET_PATH,
                model_path=out_path,
                mode="baseline",
                verbose=False,
            )
            self.assertTrue(out_path.exists())
            self.assertGreaterEqual(bundle["accuracy"], 0.70)
            self.assertGreaterEqual(bundle["macro_f1"], 0.70)
            self.assertIn("logistic_regression", bundle["comparison"])
            self.assertIn("calibrated_linear_svc", bundle["comparison"])
            self.assertIn("multinomial_nb", bundle["comparison"])

    def test_intent_service_predicts_real_sagumi_queries(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            out_path = Path(tmp_dir) / "intent_service_test.joblib"
            bundle = train_and_save_intent_model(
                dataset_path=DEFAULT_DATASET_PATH,
                model_path=out_path,
                mode="baseline",
                verbose=False,
            )
            service = IntentService()
            service._bundle = bundle

            label_price, conf_price = service.predict("Harga Biskuit Sagu Cokelat berapa kak?")
            self.assertEqual(label_price, "tanya_produk")
            self.assertGreater(conf_price, 0.5)

            label_complaint, conf_complaint = service.predict(
                "Paket saya rusak dan Crispy Brownies Sagu hancur semua"
            )
            self.assertEqual(label_complaint, "keluhan")
            self.assertGreater(conf_complaint, 0.5)


if __name__ == "__main__":
    unittest.main()

