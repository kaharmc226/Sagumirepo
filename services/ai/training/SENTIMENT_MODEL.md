# Eksperimen Model Sentimen / Urgensi Keluhan (`AI-11` - 2 Kelas: `tinggi` vs `normal`)

Dokumentasi eksperimen bertahap (**`60 → 120 → 240` kalimat**), evaluasi hold-out, dan kesimpulan lintas tahap untuk [`train_sentiment.py`](train_sentiment.py) (task side quest `AI-11` pada [`docs/TASKS.md`](../../../docs/TASKS.md)).

> **Catatan stabilitas:** Model ini terpisah dari pipeline produksi `/classify-intent` (`intent_v1.joblib`) sehingga tidak mengubah perilaku endpoint yang sedang berjalan di branch utama.

---

## 1. Definisi 2 Kelas (`tinggi` vs `normal`)

| Kelas | Kriteria Pelabelan | Aksi Operasional yang Disarankan |
|---|---|---|
| `tinggi` | Kerusakan produk berat / keamanan pangan (berjamur, basi, tengik, bau apek, ada serangga/rambut/kutu, remuk/hancur semua, pecah, robek/bocor, basah kehujanan, lewat expired), masalah transaksi/pesanan kritis (bayar 2x, uang terpotong tapi gagal, dibatalkan sepihak setelah bayar, minta refund/ganti rugi/retur, paket hilang, salah kirim, kurang item), atau eskalasi keras/mendesak (*sangat kecewa*, *dirugikan*, *masalah serius*, deadline acara). | Prioritas eskalasi langsung ke Owner Sagumi. |
| `normal` | Keluhan administratif atau keterlambatan moderat tanpa kehilangan/tuntutan refund (verifikasi transfer lambat, admin lambat merespons, status tracking/kode referensi error, salah ketik resi, klarifikasi nota, kendala UI/upload ringan) serta masukan kualitas/tampilan ringan yang masih layak konsumsi (agak melempem, sedikit gosong, cokelat agak meleleh, dus luar lecet ringan, ukuran/rasa sedikit berbeda). | Tindak lanjut antrian admin standar. |

---

## 2. Dataset Bertahap (`complaint_sentiment_v0.csv`)

Dataset disimpan di [`../data/processed/complaint_sentiment_v0.csv`](../data/processed/complaint_sentiment_v0.csv) dengan kolom `text,sentiment,source` (**100% data sintetis**, `0` duplikat setelah normalisasi) yang dibagi ke 3 tahap reprodusibel lewat flag `--source`:

| Tahap | Filter `--source` | Total Baris | Distribusi (`normal` / `tinggi`) | Split Hold-out (80/20) | Keterangan |
|---|---|---:|---|---|---|
| **Tahap 1 (60)** | `intent_v1` | `60` | `17` / `43` (tidak seimbang) | `48` train / `12` test | Seluruh 60 kalimat berlabel `keluhan` dari [`intent_synthetic_v1.csv`](../data/processed/intent_synthetic_v1.csv) |
| **Tahap 2 (120)** | `intent_v1,augmented_120` | `120` | `60` / `60` (seimbang) | `96` train / `24` test | Tahap 1 + 60 kalimat penyeimbang (`17 tinggi`, `43 normal`) |
| **Tahap 3 (240)** | *(semua / default)* | `240` | `120` / `120` (seimbang) | `192` train / `48` test | Tahap 2 + 120 kalimat perluasan (`60 tinggi`, `60 normal`) |

---

## 3. Cara Menjalankan Eksperimen & Pengujian

Jalankan perintah berikut dari direktori `services/ai`:

```powershell
cd services/ai
.\.venv\Scripts\Activate.ps1

# 1. Tahap 1: evaluasi 60 kalimat keluhan asli dari intent_synthetic_v1.csv
python -m training.train_sentiment --source intent_v1 --mode baseline

# 2. Tahap 2: evaluasi baseline & tuning pada 120 kalimat seimbang (60 normal / 60 tinggi)
python -m training.train_sentiment --source intent_v1,augmented_120 --mode tune

# 3. Tahap 3: evaluasi baseline & tuning pada dataset lengkap 240 kalimat (120 normal / 120 tinggi)
python -m training.train_sentiment --mode tune

# 4. Uji prediksi sampel interaktif
python -m training.train_sentiment --predict "Paket Biskuit Sagu Cokelat saya berjamur dan hancur minta refund sekarang!"
python -m training.train_sentiment --predict "Halo min mau tanya kok konfirmasi transfer dari pagi belum berubah statusnya ya?"

# 5. Jalankan unit test sentimen keluhan
python -m unittest -v tests/test_sentiment.py
```

---

## 4. Hasil Evaluasi Bertahap (`60 → 120 → 240`)

### Ringkasan Perkembangan Performa (20% Hold-out Test Set)

| Tahap | Jumlah Data | Distribusi (`normal`/`tinggi`) | Model Terbaik | Hold-out Accuracy | Hold-out Macro-F1 | Hold-out F1 (`tinggi`) | Hold-out Recall (`tinggi`) |
|---|---:|---|---|---:|---:|---:|---:|
| **Tahap 1** | `60` | `17` / `43` | `logistic_regression` *(seri 3 model)* | `0.6667` | `0.5556` | `0.7778` | `0.778` |
| **Tahap 2** | `120` | `60` / `60` | `logistic_regression` *(seri `calibrated_linear_svc`)* | `0.8750` | `0.8748` | `0.8800` | `0.917` |
| **Tahap 3** | `240` | `120` / `120` | `logistic_regression` *(seri `calibrated_linear_svc`)* | **`0.9375`** | **`0.9375`** | **`0.9388`** | **`0.958`** |

---

### A. Tahap 1 - 60 Kalimat `keluhan` dari `intent_synthetic_v1.csv` (`--source intent_v1`)

- **Distribusi:** `normal = 17`, `tinggi = 43` (tidak seimbang; hold-out 20% hanya `n = 12`: 3 `normal`, 9 `tinggi`).
- **Hasil baseline (3 model identik di hold-out `n = 12`):**
  - `Accuracy`: **`0.6667`**
  - `Macro-F1`: **`0.5556`**
  - `F1 (tinggi)`: `0.7778` (`Recall = 0.778`) | `F1 (normal)`: `0.3333` (`Recall = 0.333`)
- **Temuan:** Ketimpangan kelas (`17` vs `43`) dan ukuran data uji yang terlalu kecil (`n = 12`, hanya 3 sampel `normal`) membuat model lemah mengenali keluhan `normal`.

---

### B. Tahap 2 - 120 Kalimat Seimbang (`--source intent_v1,augmented_120`, Hold-out 20% `n = 24`)

- **Pembagian:** `96` train (`80%`: 48 `normal`, 48 `tinggi`) / `24` hold-out test (`20%`: 12 `normal`, 12 `tinggi`), stratified tanpa *data leakage*.
- **Tuning:** 5-fold `StratifiedKFold` `GridSearchCV` (`scoring="f1_macro"`) hanya pada 80% data latih.

| Model | Konfigurasi | CV Macro-F1 (80% Train) | Hold-out Accuracy | Hold-out Macro-F1 | Hold-out F1 (`tinggi`) | Status |
|---|---|---:|---:|---:|---:|---|
| `logistic_regression` | Baseline (`C=2.0`, word `(1,2)`, char `(3,5)`) | — | **`0.8750`** | **`0.8748`** | **`0.8800`** | **Terpilih (Tahap 2)** |
| `calibrated_linear_svc` | Baseline (`C=1.0`, word `(1,2)`, char `(3,5)`) | — | **`0.8750`** | **`0.8748`** | **`0.8800`** | Seri terbaik |
| `multinomial_nb` | Baseline (`alpha=0.5`, word `(1,2)`, char `(3,5)`) | — | `0.7500` | `0.7483` | `0.7273` | Pembanding |
| `logistic_regression_tuned` | `C=5.0`, word `(1,1)`, char `(3,5)` | `0.8230` | `0.8333` | `0.8333` | `0.8333` | Tuned pembanding |
| `calibrated_linear_svc_tuned` | `C=0.25`, word `(1,1)`, char `(3,5)` + `CalibratedClassifierCV(cv=3)` | `0.8230` | **`0.8750`** | **`0.8748`** | **`0.8800`** | Seri terbaik |
| `multinomial_nb_tuned` | `alpha=0.1`, word `(1,1)`, char `(3,5)` | `0.8230` | `0.7917` | `0.7913` | `0.7826` | Tuned pembanding |

**Detail Evaluasi Model Terbaik Tahap 2 (`logistic_regression` / `calibrated_linear_svc`, Hold-out `n = 24`):**

| Kelas | Precision | Recall | F1-Score | Support |
|---|---:|---:|---:|---:|
| `normal` | `0.909` | `0.833` | `0.870` | 12 |
| `tinggi` | `0.846` | `0.917` | `0.880` | 12 |
| **Accuracy** | | | **`0.8750`** | **24** |
| **Macro Avg** | `0.878` | `0.875` | `0.875` | 24 |

```text
Confusion Matrix (Hold-out Test Set Tahap 2, n = 24):
actual \ pred |   normal |   tinggi
-----------------------------------
       normal |       10 |        2
       tinggi |        1 |       11
```

---

### C. Tahap 3 - 240 Kalimat Seimbang (`complaint_sentiment_v0.csv` penuh, Hold-out 20% `n = 48`)

- **Pembagian:** `192` train (`80%`: 96 `normal`, 96 `tinggi`) / `48` hold-out test (`20%`: 24 `normal`, 24 `tinggi`), stratified tanpa *data leakage*.
- **Tuning:** 5-fold `StratifiedKFold` `GridSearchCV` (`scoring="f1_macro"`) hanya pada 80% data latih.

| Model | Konfigurasi | CV Macro-F1 (80% Train) | Hold-out Accuracy | Hold-out Macro-F1 | Hold-out F1 (`tinggi`) | Status |
|---|---|---:|---:|---:|---:|---|
| `logistic_regression` | Baseline (`C=2.0`, word `(1,2)`, char `(3,5)`) | — | **`0.9375`** | **`0.9375`** | **`0.9388`** | **Terpilih (`complaint_sentiment_v0.joblib`)** |
| `calibrated_linear_svc` | Baseline (`C=1.0`, word `(1,2)`, char `(3,5)`) | — | **`0.9375`** | **`0.9375`** | **`0.9388`** | Seri terbaik |
| `multinomial_nb` | Baseline (`alpha=0.5`, word `(1,2)`, char `(3,5)`) | — | `0.8750` | `0.8750` | `0.8750` | Pembanding |
| `logistic_regression_tuned` | `C=1.0`, word `(1,2)`, char `(3,5)` | `0.8949` | **`0.9375`** | **`0.9375`** | **`0.9388`** | Seri terbaik |
| `calibrated_linear_svc_tuned` | `C=0.25`, word `(1,2)`, char `(3,4)` + `CalibratedClassifierCV(cv=3)` | `0.8842` | **`0.9375`** | **`0.9375`** | **`0.9388`** | Seri terbaik |
| `multinomial_nb_tuned` | `alpha=0.1`, word `(1,2)`, char `(3,5)` | **`0.9054`** | `0.8750` | `0.8750` | `0.8750` | Tuned pembanding |

**Detail Evaluasi Model Terpilih Tahap 3 (`logistic_regression`, Hold-out `n = 48`):**

| Kelas | Precision | Recall | F1-Score | Support |
|---|---:|---:|---:|---:|
| `normal` | `0.957` | `0.917` | `0.936` | 24 |
| `tinggi` | `0.920` | `0.958` | `0.939` | 24 |
| **Accuracy** | | | **`0.9375`** | **48** |
| **Macro Avg** | `0.938` | `0.938` | `0.937` | 48 |

```text
Confusion Matrix (Hold-out Test Set Tahap 3, n = 48):
actual \ pred |   normal |   tinggi
-----------------------------------
       normal |       22 |        2
       tinggi |        1 |       23
```

---

## 5. Hasil Uji Prediksi Sampel (`--predict`, Model Final 240 Baris)

| Input | Prediksi | Confidence | Catatan |
|---|---|---:|---|
| `"Paket Biskuit Sagu Cokelat saya berjamur dan hancur minta refund sekarang!"` | `tinggi` | `0.8974` | Kerusakan pangan + tuntutan refund tepat masuk `tinggi` |
| `"Sudah bayar 2 kali tapi pesanan malah dibatalkan sepihak!"` | `tinggi` | `0.8816` | Masalah finansial kritis tepat masuk `tinggi` |
| `"Halo min mau tanya kok konfirmasi transfer dari pagi belum berubah statusnya ya?"` | `normal` | `0.9171` | Follow-up administratif sopan tepat masuk `normal` |
| `"Crispy Brownies Sagu kali ini agak kurang renyah sedikit dibanding kemarin kak"` | `normal` | `0.9486` | Masukan tekstur ringan tepat masuk `normal` |

---

## 6. Kesimpulan Berdasarkan Ketiga Tahap (`60 → 120 → 240`)

1. **Penyeimbangan kelas memberikan lompatan performa terbesar (`60 → 120`):**  
   Pada Tahap 1 (`60` kalimat, `17 normal` vs `43 tinggi`), model kesulitan mengenali kelas minoritas `normal` (`F1 = 0.333`, `Macro-F1 = 0.5556`). Begitu jumlah data digandakan dan diseimbangkan menjadi `60/60` pada Tahap 2, **Accuracy melonjak +20.83%** (`0.6667 → 0.8750`), **Macro-F1 naik +0.3192** (`0.5556 → 0.8748`), dan F1 `normal` meningkat drastis ke `0.870`.
2. **Penambahan variasi kalimat (`120 → 240`) memperkuat generalisasi secara konsisten:**  
   Menggandakan dataset seimbang menjadi `120/120` (`240` kalimat, hold-out `n = 48`) kembali menaikkan **Accuracy +6.25%** (`0.8750 → 0.9375`) dan **Macro-F1 +0.0627** (`0.8748 → 0.9375`). Total kesalahan di data uji turun menjadi hanya **3 dari 48 kalimat** (tingkat error `6.25%`).
3. **Model linear (`logistic_regression` & `calibrated_linear_svc`) paling konsisten:**  
   Di kedua tahap seimbang (`120` dan `240`), `logistic_regression` dan `calibrated_linear_svc` secara konsisten mengungguli `multinomial_nb` pada data uji terpisah (`0.8750` vs `0.7500`–`0.7917` di Tahap 2; `0.9375` vs `0.8750` di Tahap 3). Selain itu, `logistic_regression` menghasilkan skor *confidence* yang terkalibrasi secara natural (`0.88`–`0.95` pada uji sampel) dan cepat dilatih tanpa langkah kalibrasi tambahan.
4. **Sangat sesuai untuk kebutuhan *triage* keluhan UMKM Sagumi:**  
   Recall kelas `tinggi` meningkat terus di setiap tahap (**`0.778` → `0.917` → `0.958`**). Pada Tahap 3, **23 dari 24** keluhan berat/mendesak tertangkap dengan benar dan hanya 1 yang meleset ke `normal`, sehingga risiko terlewatnya isu krusial (keamanan pangan, barang rusak parah, salah kirim, atau permintaan refund) sangat rendah.
5. **Keterbatasan & rekomendasi ke depan:**  
   Seluruh `240` baris pada `complaint_sentiment_v0.csv` masih bersifat sintetis. Sebelum diintegrasikan langsung ke alur produksi (misalnya penanda prioritas di dashboard Owner), model disarankan untuk diuji dan dilatih ulang dengan log keluhan pelanggan nyata yang sudah dianonimkan pasca-rilis.
