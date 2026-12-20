"""Unit and live integration tests for FAISS + Gemini embedding RAG retriever (AI-09)."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

from app.config import settings
from rag.retriever import KnowledgeRetriever


def _fake_embed(texts: list[str], _task_type: str) -> np.ndarray:
    """Deterministic 4D keyword embeddings for offline FAISS unit tests."""
    vectors: list[list[float]] = []
    for text in texts:
        low = text.lower()
        vectors.append(
            [
                1.0 if ("cokelat" in low or "biskuit" in low) else 0.05,
                1.0 if ("kelor" in low or "daun" in low or "chips" in low) else 0.05,
                1.0 if ("kirim" in low or "ongkir" in low or "kota" in low) else 0.05,
                1.0 if ("bayar" in low or "transfer" in low) else 0.05,
            ]
        )
    return np.asarray(vectors, dtype=np.float32)


class RagFaissUnitTests(unittest.TestCase):
    def test_faiss_build_cache_hit_and_kb_hash_invalidation(self) -> None:
        sample_docs = [
            {
                "id": "product:biskuit-sagu-cokelat",
                "category": "produk",
                "title": "Biskuit Sagu Cokelat",
                "content": "Biskuit Sagu Cokelat Rp17.000",
            },
            {
                "id": "product:chips-sagu-daun-kelor",
                "category": "produk",
                "title": "Chips Sagu Daun Kelor",
                "content": "Chips Sagu Daun Kelor Rp17.000",
            },
            {
                "id": "faq:pengiriman-luar-kota",
                "category": "pengiriman",
                "title": "Pengiriman luar kota",
                "content": "Aman dikirim ke luar kota Kendari",
            },
        ]

        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp = Path(tmp_dir)
            kb_path = tmp / "kb.json"
            index_path = tmp / "rag.faiss"
            meta_path = tmp / "rag_meta.json"
            kb_path.write_text(json.dumps(sample_docs), encoding="utf-8")

            calls = {"count": 0}

            def counting_embed(texts: list[str], task_type: str) -> np.ndarray:
                calls["count"] += 1
                return _fake_embed(texts, task_type)

            retriever = KnowledgeRetriever(
                kb_path=kb_path,
                index_path=index_path,
                meta_path=meta_path,
                embedding_model="test-embed",
                embedding_dim=4,
                embed_fn=counting_embed,
            )
            retriever.load()

            self.assertEqual(retriever.backend, "faiss")
            self.assertTrue(index_path.exists())
            self.assertTrue(meta_path.exists())
            self.assertEqual(calls["count"], 1)

            hits = retriever.retrieve("harga biskuit cokelat", top_k=2)
            self.assertEqual(hits[0]["id"], "product:biskuit-sagu-cokelat")
            self.assertEqual(calls["count"], 2)

            # Second load with unchanged KB should hit disk cache without calling embed_fn
            cached = KnowledgeRetriever(
                kb_path=kb_path,
                index_path=index_path,
                meta_path=meta_path,
                embedding_model="test-embed",
                embedding_dim=4,
                embed_fn=counting_embed,
            )
            cached.load()
            self.assertEqual(cached.backend, "faiss")
            self.assertEqual(calls["count"], 2)

            # Changing KB invalidates kb_hash and triggers rebuild
            sample_docs.append(
                {
                    "id": "faq:metode-pembayaran",
                    "category": "pembayaran",
                    "title": "Metode pembayaran",
                    "content": "Pembayaran lewat transfer bank",
                }
            )
            kb_path.write_text(json.dumps(sample_docs), encoding="utf-8")
            cached.load()
            self.assertEqual(calls["count"], 3)
            self.assertEqual(len(cached.documents), 4)

    def test_falls_back_to_tfidf_when_no_api_key_or_query_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp = Path(tmp_dir)
            with patch("rag.retriever.settings") as mock_settings:
                mock_settings.has_gemini_key = False
                mock_settings.gemini_api_key = ""
                mock_settings.gemini_embedding_model = "gemini-embedding-001"
                mock_settings.embedding_dim = 768
                mock_settings.gemini_timeout_seconds = 10.0
                mock_settings.rag_index_path = tmp / "missing.faiss"
                mock_settings.rag_meta_path = tmp / "missing_meta.json"

                retriever = KnowledgeRetriever(
                    kb_path=settings.kb_path,
                    index_path=tmp / "missing.faiss",
                    meta_path=tmp / "missing_meta.json",
                )
                retriever.load()

            self.assertEqual(retriever.backend, "tfidf")
            hits = retriever.retrieve("Biskuit Sagu Cokelat", top_k=3)
            self.assertIn("product:biskuit-sagu-cokelat", [h["id"] for h in hits])

        # Transient query-time embedding failure falls back cleanly to TF-IDF
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp = Path(tmp_dir)
            fail_on_query = {"allow": True}

            def flaky_embed(texts: list[str], task_type: str) -> np.ndarray:
                if task_type == "RETRIEVAL_QUERY" and not fail_on_query["allow"]:
                    raise RuntimeError("Transient embed failure")
                return _fake_embed(texts, task_type)

            retriever = KnowledgeRetriever(
                kb_path=settings.kb_path,
                index_path=tmp / "rag.faiss",
                meta_path=tmp / "rag_meta.json",
                embedding_dim=4,
                embed_fn=flaky_embed,
            )
            retriever.load()
            self.assertEqual(retriever.backend, "faiss")
            fail_on_query["allow"] = False

            hits = retriever.retrieve("Biskuit Sagu Cokelat", top_k=3)
            self.assertIn("product:biskuit-sagu-cokelat", [h["id"] for h in hits])


@unittest.skipUnless(settings.has_gemini_key, "Requires GEMINI_API_KEY in .env")
class RagFaissLiveTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.retriever = KnowledgeRetriever()
        cls.retriever.load()

    def test_live_faiss_index_loaded_and_semantic_queries_match(self) -> None:
        self.assertEqual(self.retriever.backend, "faiss")
        self.assertTrue(settings.rag_index_path.exists())
        self.assertTrue(settings.rag_meta_path.exists())

        cases = [
            ("Hrg bskuit sagu cklat brp?", "product:biskuit-sagu-cokelat"),
            ("cemilan dari daun sehat harganya berapa?", "product:chips-sagu-daun-kelor"),
            ("bisa kirim keluar kota kendari tidak?", "faq:pengiriman-luar-kota"),
            ("bagaimana cara bayar pesanan?", "faq:metode-pembayaran"),
        ]
        for query, expected_id in cases:
            hits = self.retriever.retrieve(query, top_k=4)
            hit_ids = [h["id"] for h in hits]
            self.assertIn(
                expected_id,
                hit_ids,
                f"Expected {expected_id} in top-4 FAISS results for {query!r}, got {hit_ids}",
            )


if __name__ == "__main__":
    unittest.main()

