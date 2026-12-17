# Data Dictionary — Sagumi (A26-CS277)

> Kamus data untuk seluruh dataset bersih (`services/ai/data/processed/`) yang digunakan oleh tim **Data Science**, **AI Engineer**, dan **Full-Stack**.

---

## 1. Peran Data, Pertanyaan Bisnis & Sifat Sumber Data

### Peran Data dalam Solusi Sagumi
Data penjualan harian dan percakapan pelanggan digunakan untuk:
1. Memberikan Owner (Ibu Hajar) ringkasan produk prioritas stok dan jadwal produksi optimal pada Dashboard Analytics.
2. Melatih model prediksi kebutuhan stok (`services/ai/training/train_forecast.py`) agar Owner dapat menyimulasikan kebutuhan produksi 7–30 hari ke depan pada hari normal maupun momen puncak.
3. Melatih model klasifikasi intent chatbot (`services/ai/training/train_intent.py`) agar pesan pelanggan otomatis diarahkan ke alur RAG atau eskalasi Owner.

### 3 Pertanyaan Bisnis Utama (Notebook `01_sales_eda_and_stock_forecasting.ipynb`)
1. **Tren & Kontribusi Produk:** Bagaimana tren penjualan dan perbandingan rata-rata permintaan harian antar 5 varian produk Sagumi sepanjang 2025–2026 untuk menentukan prioritas stok utama?
2. **Siklus Pemesanan Mingguan:** Bagaimana pola fluktuasi permintaan berdasarkan hari dalam seminggu (*weekday* vs *weekend*) untuk menentukan jadwal produksi & *restock* optimal?
3. **Antisipasi Lonjakan Musiman & Event:** Seberapa besar lonjakan permintaan pada periode persiapan hari besar (Pra-Idul Fitri & Idul Adha) serta agenda pameran KPwBI Sultra sebagai dasar fitur dan simulasi estimasi stok?

### Status & Sifat Data (Transparansi Sumber)

- Seluruh dataset historis penjualan harian & percakapan intent yang tersimpan di `services/ai/data/processed/` bersifat **100% sintetis (`synthetic`)** yang disusun menyerupai karakteristik operasional **UMKM Sagumi Kendari** (5 varian produk, siklus *restock* 18 mitra toko pada hari kerja Senin–Jumat, lonjakan Pra-Idul Fitri H-14 s.d. H-1, Idul Adha, dan agenda acara KPwBI Sultra).
- **Keterbatasan utama yang wajib diketahui:**
  1. Pada `sagumi_clean_harian.csv`, sekitar **45%** baris hari tidak memiliki catatan penjualan (`status != "tercatat"`, `y_tercatat = NaN`). Dari data saja tidak dapat dibedakan antara hari tanpa penjualan vs hari yang tidak dicatat.
  2. Kolom `faktor_acara_rata2` pada kalender awal belum terverifikasi sumbernya apakah murni pra-event atau diturunkan dari historis; oleh karena itu **model produksi (`train_forecast.py` / `stock_forecast_glm.json`) dilatih hanya menggunakan fase kalender murni yang diturunkan dari flag & label tanggal tanpa `faktor_acara_rata2`**.
  3. Dataset bersifat sintetis sehingga pola di produksi wajib dievaluasi ulang setelah transaksi riil terkumpul di Supabase `orders`.

---

## 2. Pemetaan Nama Produk (Dataset DS ↔ Katalog Database Supabase)

| Nama di Dataset DS (`nama_produk`) | Nama Resmi di DB (`products.name`) | `products.id` (UUID Seed) |
|---|---|---|
| `Biskuit Sagu Cokelat` | `Biskuit Sagu Cokelat` | `19ffbcc1-bf2f-4407-b11f-a07126aa0ed4` |
| `Crispy Kukis Brownies Sagu` | `Crispy Brownies Sagu` | `7d398a14-2ca5-4560-9ab0-c07e5548e2a1` |
| `Chips Sagu Daun Kelor` | `Chips Sagu Daun Kelor` | `adbf5138-3b0f-4240-85e3-2b087fc87cfe` |
| `Biskuit Sagu Mete` | `Biskuit Sagu Mete` | `76409f60-788d-4d6a-bc86-e6279d9eb937` |
| `TengTeng Cokelat Mete` | `Teng-Teng Cokelat Mete` | `1ac7a9f9-dba3-4b84-8f12-7c024c1d1d3b` |

---

## 3. `sagumi_clean_harian.csv` (`3.650` baris: 730 hari × 5 produk, `2025-01-01` – `2026-12-31`)

| Kolom | Tipe | Satuan / Nilai | Deskripsi & Cara Pemakaian |
|---|---|---|---|
| `tanggal` | `date` (`YYYY-MM-DD`) | — | Tanggal pengamatan harian |
| `nama_produk` | `string` | 5 varian | Nama varian produk Sagumi (lihat tabel pemetaan §2) |
| `y` | `float` / `NaN` | bungkus/hari | Nilai penjualan harian mentah sebelum pemisahan |
| `status` | `string` | `tercatat` / `tidak_ada_catatan` | Menandai apakah hari tersebut memiliki catatan penjualan |
| `hari_minggu` | `string` | `Senin`..`Minggu` | Nama hari dalam bahasa Indonesia |
| `label_acara` | `string` / `NaN` | teks | Keterangan agenda/momen kalender bila ada (mengandung penanda `"(persiapan)"` untuk H-7 menjelang pameran, yang dipakai `train_forecast.py` membentuk fase `acara_persiapan`) |
| `flag_ramadan` | `boolean` | `True`/`False` | Penanda periode bulan Ramadan |
| `flag_pra_idul_fitri` | `boolean` | `True`/`False` | Penanda fase persiapan Lebaran (H-14 s.d. H-1) |
| `flag_idul_fitri` | `boolean` | `True`/`False` | Di CSV mentah hanya menandai **H0 Idul Fitri (1 hari)**; jendela libur Lebaran (`H0..H+3`) & pemulihan (`H+4..H+7`) diturunkan dari offset H0 oleh `train_forecast.py` |
| `flag_idul_adha` | `boolean` | `True`/`False` | Di CSV mentah hanya menandai **H0 Idul Adha (1 hari)**; jendela pra-Idul Adha (`H-7..H-1`), libur (`H0..H+2`), & pasca (`H+3..H+5`) diturunkan dari offset H0 oleh `train_forecast.py` |
| `flag_acara_bi` | `boolean` | `True`/`False` | Penanda hari-H pameran / agenda KPwBI Sultra (tidak mencakup hari persiapan H-7) |
| `faktor_acara_rata2` | `float` | `0.324`–`2.865` | Faktor pengali historis kalender *(hanya untuk eksplorasi notebook; tidak dipakai di model produksi)* |
| `y_tercatat` | `float` / `NaN` | bungkus/hari | **Target utama training & evaluasi model forecasting** (tetap `NaN` bila tidak tercatat agar evaluasi bebas bias imputasi) |
| `y_imputed` | `integer` | bungkus/hari | Nilai penjualan kontinu (hari `NaN` diisi median per `(nama_produk, hari_minggu)`) untuk visualisasi tren & agregasi |
| `tahun` | `integer` | `2025` / `2026` | Tahun kalender |
| `bulan` | `integer` | `1`–`12` | Bulan kalender |
| `nama_bulan` | `string` | `YYYY-MM` | Label tahun-bulan untuk agregasi |
| `is_weekend` | `boolean` | `True`/`False` | `True` jika hari `Sabtu` atau `Minggu` |

---

## 4. `sagumi_clean_mingguan.csv` (`525` baris: resampling mingguan `W-MON` per produk)

| Kolom | Tipe | Satuan / Nilai | Deskripsi |
|---|---|---|---|
| `nama_produk` | `string` | 5 varian | Nama varian produk Sagumi |
| `tanggal` | `date` (`YYYY-MM-DD`) | — | Tanggal akhir minggu (`W-MON`) |
| `total_tercatat` | `float` | bungkus/minggu | Total `y_tercatat` pada minggu tersebut (Target B) |
| `total_imputed` | `integer` | bungkus/minggu | Total `y_imputed` pada minggu tersebut (Target A pembanding) |
| `jumlah_hari_tercatat` | `integer` | `0`–`7` | Jumlah hari dengan catatan valid dalam minggu tersebut |
| `ada_acara_bi` | `boolean` | `True`/`False` | `True` jika ada minimal 1 hari acara KPwBI Sultra pada minggu tersebut |
| `ada_pra_lebaran` | `boolean` | `True`/`False` | `True` jika ada minimal 1 hari fase Pra-Idul Fitri pada minggu tersebut |

---

## 5. `intent_synthetic_v1.csv` (`240` baris: `60` per kelas)

| Kolom | Tipe | Nilai Valid | Deskripsi |
|---|---|---|---|
| `text` | `string` | teks bebas (ID) | Kalimat pertanyaan/pesan pelanggan sintetis dengan variasi singkatan & typo |
| `intent` | `string` | `tanya_produk`, `pemesanan`, `keluhan`, `lain_lain` | Label kelas intent untuk model klasifikasi `services/ai/training/train_intent.py` |

---

## 6. Cara Penggunaan oleh Tim Lain

- **AI Engineer / FastAPI (`services/ai`):**
  - Jalankan `python -m training.train_forecast` (menggunakan environment dengan `pandas` & `scikit-learn`; `lightgbm` opsional untuk komparasi `v1`) untuk menghasilkan ulang `sagumi_clean_harian.csv`, `sagumi_clean_mingguan.csv`, dan artefak ringan `models/stock_forecast_glm.json` (`poisson_glm_event_phase_v2`, ~11,5 KB).
  - Di runtime FastAPI, `app/services/forecast_service.py` mengevaluasi langsung tabel koefisien `base_log` & `log_lift` dari `stock_forecast_glm.json` dengan Python murni tanpa dependency `lightgbm`/`pandas`, menerapkan jendela durasi event realistis, dan memetakan 5 `nama_produk` DS ke `product_id` Supabase. (Histori perubahan v1→v2 didokumentasikan di `training/FORECAST_MODEL_HISTORY.md`.)
- **Full-Stack (`apps/api` & `apps/web`):**
  - Gunakan `GET /api/v1/admin/analytics/stock-forecast?days=7&event_mode=normal` (dilindungi JWT Owner) untuk menampilkan rekomendasi stok per produk pada tab **Perkiraan Stok** di `AdminAnalyticsPage.jsx`.
  - Data transaksi live dari Supabase (`orders` & `order_items`) tetap menjadi sumber utama untuk grafik omzet, total order, dan produk terlaris (`/summary`, `/sales-trend`).
