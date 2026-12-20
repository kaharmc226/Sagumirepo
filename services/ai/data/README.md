# services/ai/data

Datasets for intent classification, analytics and stock forecasting.

| Folder | In Git? | Contents |
|---|---|---|
| `raw/` | ❌ **No** (gitignored) | Original data from the Owner (sales exports, chat logs). May contain customer names/phone numbers. |
| `interim/` | ❌ No (gitignored) | Temporary cleaning outputs. |
| `processed/` | ✅ Yes | Cleaned, **anonymized** datasets used for training (`intent_synthetic_v1.csv`, `complaint_sentiment_v0.csv`, `sagumi_clean_harian.csv`, `sagumi_clean_mingguan.csv`). |

## Rules

- Never commit raw Owner data or anything containing customer personal data (name, phone, address).
- Share raw files through the team drive; put the link in the team chat, not here.
- Synthetic data must be clearly labeled (e.g. `intent_synthetic_v0.csv`, `intent_synthetic_v1.csv`, `sagumi_clean_harian.csv`).
- Keep processed files small (< 5 MB). Document every column in [`data_dictionary.md`](data_dictionary.md) (`DS-02`).

## Dataset Penjualan & Forecasting (`sagumi_clean_harian.csv`, `sagumi_clean_mingguan.csv`)

- **Label / Sifat Data:** **100% data sintetis v2** (`synthetic`), dirancang menyerupai dinamika UMKM Sagumi (5 varian produk, pola *weekday* restock 18 mitra toko, serta lonjakan Pra-Idul Fitri, Idul Adha, dan acara KPwBI Sultra).
- **Kamus Data & Keterbatasan Lengkap:** Lihat [`data_dictionary.md`](data_dictionary.md).

## Dataset Intent Classifier (`intent_synthetic_v1.csv`)

- **Label / Sifat Data:** **100% data sintetis** (`synthetic`), dibuat karena log percakapan historis pelanggan UMKM belum tersedia dalam jumlah mencukupi.
- **Jumlah & Distribusi Kelas:** `240` baris (`60` per kelas: `tanya_produk`, `pemesanan`, `keluhan`, `lain_lain`), `0` duplikat.
- **Format Kolom:** `text` (kalimat pelanggan berbahasa Indonesia), `intent` (salah satu dari 4 kelas di atas).
- **Sumber & Cara Pembuatan:** Disusun manual oleh tim mengacu pada **5 produk asli UMKM Sagumi** (`Biskuit Sagu Cokelat`, `Crispy Brownies Sagu`, `Chips Sagu Daun Kelor`, `Biskuit Sagu Mete`, `Teng-Teng Cokelat Mete`), alur pemesanan website (`docs/API_CONTRACT.md`), variasi singkatan/typo chat Indonesia, skenario komplain, serta pertanyaan di luar konteks Sagumi.
- **Keterbatasan:** Karena belum berasal dari log chat pelanggan nyata di produksi, distribusi bahasa alami di lapangan (slang lokal baru atau kalimat sangat pendek/ambigu) dapat berbeda sehingga akurasi model perlu dipantau dan diperkaya ulang setelah rilis.

## Dataset Sentimen / Urgensi Keluhan (`complaint_sentiment_v0.csv`)

- **Label / Sifat Data:** **100% data sintetis** (`synthetic`) untuk side quest `AI-11` (*Model sentimen keluhan ≥2 kelas*).
- **Jumlah & Distribusi Kelas:** `240` baris unik (`120` kelas `tinggi`, `120` kelas `normal`), `0` duplikat setelah normalisasi.
- **Format Kolom:** `text` (kalimat keluhan pelanggan), `sentiment` (`tinggi` atau `normal`), `source` (`intent_v1` untuk 60 kalimat `keluhan` awal dari `intent_synthetic_v1.csv`, `augmented_120` untuk 60 kalimat penyeimbang Tahap 2 menjadi `60/60`, dan `augmented_240` untuk 120 kalimat perluasan Tahap 3 menjadi `120/120`).
- **Keterbatasan:** Masih berbasis data sintetis internal; perlu dikalibrasi ulang jika log keluhan nyata dari pelanggan Sagumi sudah terkumpul di produksi.
