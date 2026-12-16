# Eksperimen Model Intent Classifier (`AI-01` & `AI-05`)

Dokumentasi eksperimen, tuning, dan evaluasi [`train_intent.py`](train_intent.py) untuk klasifikasi intent chatbot Sagumi (task `AI-01` & `AI-05` pada [`docs/TASKS.md`](../../../docs/TASKS.md)).

> Untuk histori pengembangan, audit kesalahan `v1`, dan perbandingan metrik **Model Prediksi Kebutuhan Stok (`DS-06` → `DS-09`)**, lihat [`FORECAST_MODEL_HISTORY.md`](FORECAST_MODEL_HISTORY.md).
> Untuk eksperimen side quest **Model Sentimen / Urgensi Keluhan 2 Kelas (`AI-11`: `tinggi` vs `normal`)**, lihat [`SENTIMENT_MODEL.md`](SENTIMENT_MODEL.md).

---

## Panduan Eksperimen, Tuning & Dokumentasi (`AI-05` — Model `v2`)

Siapa pun di tim dapat menjalankan ulang eksperimen dengan `intent_synthetic_v1.csv` (240 kalimat berbasis 5 produk asli UMKM Sagumi, 60 per kelas, 0 duplikat) melalui perintah di bawah ini dari direktori `services/ai`:

### 1. Aktifkan virtual environment
```powershell
cd services/ai
.\.venv\Scripts\Activate.ps1
```

### 2. Jalankan evaluasi baseline (80/20 stratified hold-out split)
```powershell
python -m training.train_intent --mode baseline
```
Catat hasil **Accuracy** dan **Macro-F1** pada 20% *hold-out test set* untuk ke-3 model (`logistic_regression`, `calibrated_linear_svc`, `multinomial_nb`).

### 3. Jalankan hyperparameter tuning (GridSearchCV 5-fold hanya pada 80% train split)
```powershell
python -m training.train_intent --mode tune
```
Proses ini mencari kombinasi `word ngram_range`, `char ngram_range`, dan `C` terbaik di data latih (tanpa menyentuh data uji), lalu menguji model hasil tuning pada *hold-out test set* yang sama dan menyimpan pemenangnya ke `services/ai/models/intent_v1.joblib`.

### 4. Uji kalimat pelanggan secara interaktif
```powershell
python -m training.train_intent --predict "Hrg biskut sagu coklat brp ya kak?"
python -m training.train_intent --predict "Paket Crispy Brownies Sagu saya hancur semua"
python -m training.train_intent --predict "Mau pesan Teng-Teng Cokelat Mete 2 bungkus"
python -m training.train_intent --predict "Siapa presiden Indonesia sekarang?"
```

### 5. Jalankan seluruh unit test AI
```powershell
python -m unittest -v tests/test_intent.py tests/test_chat.py
```

---

### Hasil Eksperimen `v2` (`AI-05` — Model Terpilih `calibrated_linear_svc_tuned`)

- [x] Jalankan `--mode baseline` dan catat perbandingan 3 model di 20% hold-out test set
- [x] Jalankan `--mode tune` dan catat parameter terbaik + Confusion Matrix
- [x] Uji minimal 4 kalimat lewat `--predict` (termasuk boundary keluhan pembayaran) dan cek skor *confidence*
- [x] Jalankan `python -m unittest -v tests/test_intent.py tests/test_chat.py`
- [ ] Salin ringkasan akhir ke `README.md` utama (`OPS-13`)

**Dataset & Keseimbangan Kelas (`intent_synthetic_v1.csv`):**
- Total unik: `240` sampel (`60` per kelas → seimbang, `0` duplikat setelah normalisasi).
- Pembagian: `192` train (`80%`) / `48` hold-out test (`20%`), stratified tanpa *data leakage*.
- Penanganan ketidakseimbangan kelas: keempat kelas dibuat seimbang (`60/60/60/60`) dan `class_weight="balanced"` tetap dipertahankan pada `LogisticRegression` & `LinearSVC` sebagai pengaman jika dataset bertambah tidak seimbang nanti.
- Sifat data: **100% sintetis** (lihat [`../data/README.md`](../data/README.md) untuk sumber, cara pembuatan, dan keterbatasan).

**Tabel Perbandingan Model & Pengaruh Tuning (Hold-out Test Set 20%, `n = 48`):**

| Model | Konfigurasi | CV Macro-F1 (80% Train) | Hold-out Accuracy | Hold-out Macro-F1 | Status |
|---|---|---:|---:|---:|---|
| `logistic_regression` | Baseline (`C=2.0`, word `(1,2)`, char `(3,5)`) | — | `0.7292` | `0.7257` | Pembanding |
| `calibrated_linear_svc` | Baseline (`C=1.0`, word `(1,2)`, char `(3,5)`) | — | `0.7500` | `0.7460` | Pembanding |
| `multinomial_nb` | Baseline (`alpha=0.5`, word `(1,2)`, char `(3,5)`) | — | `0.7500` | `0.7384` | Pembanding |
| `logistic_regression_tuned` | `C=2.0`, word `(1,2)`, char `(3,4)` | `0.8032` | `0.7500` | `0.7462` | Tuned pembanding |
| `calibrated_linear_svc_tuned` | `C=1.0`, word `(1,1)`, char `(3,4)` + `CalibratedClassifierCV(cv=3)` | **`0.8111`** | **`0.8125`** | **`0.8112`** | **Terpilih (`intent_v1.joblib`)** |

**Perbandingan Before (`v0` / Baseline) vs. After (`v2` Tuned):**
- **Dataset & fitur baru (`v0` → `v1`):** menyelaraskan 240 kalimat ke 5 produk asli UMKM Sagumi + kamus normalisasi di [`preprocess.py`](preprocess.py) menaikkan baseline `calibrated_linear_svc` dari Macro-F1 `0.7200` (`v0` CV) menjadi `0.7460` pada hold-out test set baru (`v1`).
- **Pengaruh Hyperparameter Tuning (`baseline` → `tune` pada `v1`):** menyederhanakan `word_ngram` ke `(1, 1)` dan `char_ngram` ke `(3, 4)` memangkas *overfitting* n-gram jarang pada korpus 192 kalimat latih—Hold-out Accuracy naik **+6.25%** (`0.7500` → `0.8125`) dan Hold-out Macro-F1 naik **+0.0652** (`0.7460` → `0.8112`).

**Detail Evaluasi Model Terpilih (`calibrated_linear_svc_tuned` pada Hold-out Test Set):**

| Kelas | Precision | Recall | F1-Score | Support |
|---|---:|---:|---:|---:|
| `keluhan` | `0.800` | `0.667` | `0.727` | 12 |
| `lain_lain` | `0.909` | `0.833` | `0.870` | 12 |
| `pemesanan` | `0.833` | `0.833` | `0.833` | 12 |
| `tanya_produk` | `0.733` | `0.917` | `0.815` | 12 |
| **Accuracy** | | | **`0.8125`** | **48** |
| **Macro Avg** | `0.819` | `0.812` | `0.811` | 48 |

```text
Confusion Matrix (Hold-out Test Set):
actual \ pred |      keluhan |    lain_lain |    pemesanan | tanya_produk
-------------------------------------------------------------------------
      keluhan |            8 |            1 |            1 |            2
    lain_lain |            0 |           10 |            1 |            1
    pemesanan |            1 |            0 |           10 |            1
 tanya_produk |            1 |            0 |            0 |           11
```

**Alasan Pemilihan Model Terbaik & Analisis Error (`AI-05`):**
1. **Performa tertinggi di data uji terpisah:** `calibrated_linear_svc_tuned` mencatat `Hold-out Accuracy = 0.8125` dan `Hold-out Macro-F1 = 0.8112`, mengungguli seluruh model baseline maupun `logistic_regression_tuned` (`0.7462`).
2. **Pemisahan `pemesanan` membaik signifikan:** F1 kelas `pemesanan` meningkat dari `0.612` (`v0`) → `0.720` (baseline `v1`) → `0.833` (`v2` tuned).
3. **Sisa area error (`keluhan` Recall `0.667`):** dari 12 sampel uji `keluhan`, 4 meleset (2 ke `tanya_produk` saat kalimat komplain menyebut nama/tekstur produk tanpa kata komplain eksplisit, 1 ke `pemesanan`, 1 ke `lain_lain`). Risiko mitigasi: pada `POST /api/v1/chat`, jika `keluhan` terdeteksi di bawah threshold `0.6`, pesan tetap diteruskan ke Gemini + RAG yang memiliki aturan eskalasi Owner di [`system_prompt.txt`](../prompts/system_prompt.txt).

**Hasil Uji Prediksi Sampel (`--predict`):**

| Input | Prediksi | Confidence | Catatan |
|---|---|---:|---|
| `"Hrg biskut sagu coklat brp ya kak?"` | `tanya_produk` | `0.9737` | Typo `hrg`, `biskut`, `coklat`, `brp` ternormalisasi |
| `"Mau pesan Teng-Teng Cokelat Mete 2 bungkus"` | `pemesanan` | `0.9555` | Tepat memetakan niat pesan produk asli |
| `"Paket Crispy Brownies Sagu saya hancur semua"` | `keluhan` | `0.8570` | Melewati threshold `0.60` → shortcut eskalasi Owner |
| `"Saya sudah bayar kemarin tapi status belum dikonfirmasi"` | `keluhan` | `0.9310` | Boundary keluhan pembayaran tepat terdeteksi |
| `"Siapa presiden Indonesia sekarang?"` | `lain_lain` | `0.9243` | Out-of-context tepat masuk `lain_lain` |

**Sumber Dataset & Library (`AI-05`):**
- **Dataset:** [`../data/processed/intent_synthetic_v1.csv`](../data/processed/intent_synthetic_v1.csv) (100% sintetis internal tim berdasarkan 5 produk asli UMKM Sagumi).
- **Library:** `scikit-learn` (`TfidfVectorizer`, `FeatureUnion`, `LinearSVC`, `LogisticRegression`, `MultinomialNB`, `CalibratedClassifierCV`, `GridSearchCV`), `joblib`, `numpy`.

---

## Arsip Historis: Baseline `v0` (`AI-01`)

Dokumentasi hasil eksperimen baseline awal dari `train_intent.py` pada dataset awal `intent_synthetic_v0.csv` (disimpan sebagai pembanding historis).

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
