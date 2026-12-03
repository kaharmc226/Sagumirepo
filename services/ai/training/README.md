# Eksperimen Model Intent Classifier (`AI-01` — Baseline `v0`)

Dokumentasi hasil eksperimen baseline dari [`train_intent.py`](train_intent.py) untuk klasifikasi intent chatbot Sagumi (task `AI-01` pada [`docs/TASKS.md`](../../../docs/TASKS.md)).

## Konfigurasi Eksperimen

- **Skrip:** `python -m training.train_intent` (dari direktori `services/ai`)
- **Dataset:** [`../data/processed/intent_synthetic_v0.csv`](../data/processed/intent_synthetic_v0.csv) — **100 sampel** (25 sampel per kelas: `keluhan`, `lain_lain`, `pemesanan`, `tanya_produk`)
- **Preprocessing:** [`normalize_indonesian_text`](preprocess.py) (lowercase, hapus URL/simbol non-alfanumerik, reduksi karakter berulang, normalisasi slang/typo bahasa Indonesia)
- **Ekstraksi Fitur (`FeatureUnion`):**
  - Word TF-IDF (`ngram_range=(1, 2)`, `sublinear_tf=True`, `min_df=1`)
  - Char `char_wb` TF-IDF (`ngram_range=(3, 5)`, `sublinear_tf=True`, `min_df=2`)
- **Skema Evaluasi:** 5-fold `StratifiedKFold` (`shuffle=True`, `random_state=42`) menggunakan `cross_val_predict`
- **Artefak Output:** `services/ai/models/intent_v0.joblib`

---

## Tabel Perbandingan Model

| Model | Hyperparameter Utama | Akurasi | Macro-F1 | Status |
|---|---|---:|---:|---|
| `logistic_regression` | `class_weight="balanced"`, `C=2.0`, `max_iter=1000` | —* | `0.6891` | Baseline pembanding |
| `calibrated_linear_svc` | `LinearSVC(class_weight="balanced", C=1.0)` + `CalibratedClassifierCV(cv=3, method="sigmoid")` | **`0.720` (72.0%)** | **`0.7200`** | **Terpilih (`intent_v0.joblib`)** |

*\*Catatan: Output standar `train_intent.py` hanya mencetak `macro-F1` untuk semua kandidat model dan mencetak `classification_report` (termasuk `accuracy`) hanya untuk model terpilih.*

---

## Detail Evaluasi Model Terpilih (`calibrated_linear_svc`)

| Kelas | Precision | Recall | F1-Score | Support |
|---|---:|---:|---:|---:|
| `keluhan` | `0.667` | `0.720` | `0.692` | 25 |
| `lain_lain` | `0.792` | `0.760` | `0.776` | 25 |
| `pemesanan` | `0.625` | `0.600` | `0.612` | 25 |
| `tanya_produk` | `0.800` | `0.800` | `0.800` | 25 |
| **Accuracy** | | | **`0.720`** | **100** |
| **Macro Avg** | `0.721` | `0.720` | `0.720` | 100 |
| **Weighted Avg** | `0.721` | `0.720` | `0.720` | 100 |

---

## Alasan Pemilihan Model Terbaik

`calibrated_linear_svc` dipilih sebagai model terbaik untuk baseline `v0` dengan pertimbangan berikut:

1. **Performa `macro-F1` lebih tinggi (+0.0309):** `calibrated_linear_svc` (`0.7200`) mengungguli `logistic_regression` (`0.6891`) pada evaluasi 5-fold Stratified CV, menunjukkan pemisahan yang lebih baik secara merata di keempat kelas.
2. **Sesuai untuk fitur teks TF-IDF berdimensi tinggi pada data kecil:** Gabungan word n-gram `(1, 2)` dan char n-gram `(3, 5)` menghasilkan vektor fitur sparse berdimensi besar dibanding jumlah sampel (100 baris). Pendekatan maximum-margin pada `LinearSVC` cenderung lebih efektif pada kondisi tersebut.
3. **Menghasilkan probabilitas terkalibrasi untuk routing:** `LinearSVC` murni tidak menyediakan `predict_proba()`. Dengan membungkusnya menggunakan `CalibratedClassifierCV(method="sigmoid")`, model tetap dapat menghasilkan skor *confidence* yang dibutuhkan oleh [`intent_service.py`](../app/services/intent_service.py) serta aturan routing pada [`docs/API_CONTRACT.md`](../../../docs/API_CONTRACT.md) (intent `keluhan` dengan `confidence >= 0.6` langsung diarahkan ke kontak Owner).

---

## Catatan & Langkah Selanjutnya

- **Area terlemah saat ini:** Kelas `pemesanan` (`F1 = 0.612`) dan `keluhan` (`F1 = 0.692`) masih cukup sering tertukar karena kemiripan kata kunci (misalnya *pesanan*, *transfer*, *status*) dan jumlah sampel yang masih terbatas (25 per kelas).
- **Iterasi berikutnya (`DS-04` & `AI-05`):** Jalankan ulang eksperimen setelah dataset `DS-04` (150–300 contoh terlabel + split train/test 80/20 tanpa *data leakage*) tersedia, lalu lakukan analisis *confusion matrix* serta tuning hyperparameter dan normalisasi slang di [`preprocess.py`](preprocess.py).
