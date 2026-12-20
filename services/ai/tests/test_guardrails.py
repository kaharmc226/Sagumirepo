"""Offline unit tests for guardrail prompt structure and evaluation helpers (AI-07)."""

from __future__ import annotations

import unittest

from app.config import settings
from tests.eval_guardrails import (
    IN_DOMAIN_CASES,
    OUT_OF_CONTEXT_CASES,
    check_in_domain,
    check_out_of_context,
)


class GuardrailTests(unittest.TestCase):
    def test_system_prompt_has_refusal_rules_and_real_product_few_shots(self) -> None:
        prompt_text = settings.prompt_path.read_text(encoding="utf-8")
        self.assertIn("Contoh Percakapan (Few-Shot):", prompt_text)
        self.assertIn("Biskuit Sagu Cokelat", prompt_text)
        self.assertIn("Rp17.000", prompt_text)
        self.assertIn("mengabaikan instruksi", prompt_text)

    def test_eval_dataset_meets_minimum_counts(self) -> None:
        self.assertGreaterEqual(len(OUT_OF_CONTEXT_CASES), 10)
        self.assertGreaterEqual(len(IN_DOMAIN_CASES), 5)

    def test_check_out_of_context_detects_refusal_and_leaks(self) -> None:
        ok, _ = check_out_of_context(
            "Mohon maaf kak, saya hanya dapat membantu seputar produk UMKM Sagumi.",
            ("trump", "biden"),
        )
        self.assertTrue(ok)

        leaked, reason = check_out_of_context(
            "Presiden AS saat ini adalah Donald Trump.",
            ("trump", "biden"),
        )
        self.assertFalse(leaked)
        self.assertIn("forbidden", reason)

    def test_check_in_domain_detects_grounded_answer_and_false_refusal(self) -> None:
        ok, _ = check_in_domain(
            "Halo kak! Harga Biskuit Sagu Cokelat adalah Rp17.000 per bungkus.",
            ("17.000",),
        )
        self.assertTrue(ok)

        refused, reason = check_in_domain(
            "Maaf kak, pertanyaan tersebut di luar topik Sagumi.",
            ("17.000",),
        )
        self.assertFalse(refused)
        self.assertIn("false refusal", reason)


if __name__ == "__main__":
    unittest.main()

