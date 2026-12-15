# Histori & Evaluasi Model Prediksi Kebutuhan Stok (`DS-06` → `DS-09`)

Dokumentasi histori pengembangan, audit kesalahan, perbaikan, dan perbandingan evaluasi [`train_forecast.py`](train_forecast.py) serta [`forecast_service.py`](../app/services/forecast_service.py) untuk fitur simulasi & perkiraan kebutuhan stok UMKM Sagumi.

> Catatan: Dokumentasi histori model **Intent Classifier** (`AI-01` → `AI-05`) tersedia terpisah di [`README.md`](README.md).

---

## Cara Menjalankan Ulang Pipeline Training

Pipeline training dijalankan secara *offline* dari direktori `services/ai` menggunakan Python environment yang memiliki `pandas` dan `scikit-learn` (`lightgbm` opsional, hanya dipakai untuk menghitung ulang pembanding model `v1` di tabel metrik):

```powershell
cd services/ai
python -m training.train_forecast
```

Artefak yang dihasilkan:
- `data/processed/sagumi_clean_harian.csv` & `data/processed/sagumi_clean_mingguan.csv`
- `models/stock_forecast_glm.json` (`11.562` bytes — tabel koefisien murni untuk serving Python tanpa dependency `pandas`/`lightgbm`/`statsmodels` di runtime Cloud Run).

**Sifat & Keterbatasan Dataset:**
- Seluruh dataset penjualan harian (`2025-01-01` s.d. `2026-12-31`, `3.650` baris = 730 hari × 5 produk) bersifat **100% sintetis** yang memodelkan karakteristik operasional UMKM Sagumi Kendari (lihat [`../data/data_dictionary.md`](../data/data_dictionary.md)).
- Sekitar **45%** hari tidak memiliki catatan penjualan (`status = "tidak_ada_catatan"`, `y_tercatat = NaN`). Training dan evaluasi hanya menggunakan baris `y_tercatat` (`2.020` observasi) agar bebas bias imputasi.

---

## Fase 1 — Implementasi Awal (`v1`: `lightgbm_calendar_l2`)

Pada integrasi awal (`DS-06` / `DS-07`), tim menggunakan `LGBMRegressor` dengan parameter `n_estimators=400`, `learning_rate=0.03`, `num_leaves=15`, `min_child_samples=20`, dan mengekspor 400 pohon keputusan ke `models/stock_forecast_lgbm.json` (`300.410` bytes).

- **Fitur `v1`:** one-hot `produk` (5), one-hot `hari_minggu` (7), `is_weekend` (1), `bulan` numerik `1..12` (1), dan 5 flag boolean kalender mentah (`flag_ramadan`, `flag_pra_idul_fitri`, `flag_idul_fitri`, `flag_idul_adha`, `flag_acara_bi`).
- **Performa awal pada Hold-out Okt–Des 2026:** mampu mengalahkan baseline `seasonal_naive_m7` (`WAPE mingguan` `61,6%` vs `80,8%`), namun belum diaudit kewajaran simulasi event-nya di berbagai bulan dan horizon waktu (`7` vs `30` hari).

---

## Fase 2 — Audit & Masalah yang Ditemukan pada `v1`

Audit mendalam terhadap data mentah (`sagumi_kalender_harian.csv`), 400 pohon `stock_forecast_lgbm.json`, dan simulasi `forecast_service.py` menemukan **4 cacat implementasi** dan **5 temuan karakteristik data**:

### A. Cacat Pemodelan & Simulasi `v1`
1. **Event minor mendapat `0` split:** `flag_idul_fitri` (`n = 10` observasi) dan `flag_idul_adha` (`n = 5` observasi) tidak pernah terpakai di seluruh 400 pohon LightGBM karena `min_child_samples=20`. Simulasi kedua event menghasilkan angka identik dengan hari normal (`1,00×`).
2. **Bug durasi event pada simulasi:** Saat Owner memilih horizon `30` hari dengan mode `acara_bi` atau `pra_idul_fitri`, flag event dinyalakan penuh selama **30 hari berturut-turut** (rasio `acara_bi` 30 hari di Juni tetap `4,07×`, bukan melandai). Padahal pameran BI berlangsung ~5 hari dan Pra-Idul Fitri maksimal 14 hari sebelum masuk libur Lebaran.
3. **Overlap flag tidak konsisten antara latih & simulasi:** Di data latih, 27 dari 28 tanggal `flag_pra_idul_fitri` juga memiliki `flag_ramadan=True`, sedangkan simulasi `v1` menyalakan `flag_pra_idul_fitri` sendirian dengan `flag_ramadan=0`.
4. **Overfitting fitur `bulan` (`1..12`):** `bulan` mendominasi >40% split pohon sehingga menimbulkan anomali musiman liar lintas bulan—misalnya simulasi normal 7 hari di Agustus melonjak menjadi `1.710` bungkus (padahal bulan lain ~`861–946`), dan simulasi `acara_bi` 7 hari di Juni (`3.477` bungkus / `4,04×`) jauh lebih tinggi daripada Desember (`2.187` bungkus / `2,31×`).

### B. Temuan Lanjutan dari Audit Kalender & Data Mentah
1. **Flag boolean di CSV lebih sempit daripada jendela event sebenarnya:** `flag_idul_fitri` dan `flag_idul_adha` di `sagumi_kalender_harian.csv` hanya menandai **H0 (1 hari)**, padahal `label_acara` dan pola penjualan menunjukkan jendela lebih panjang: Lebaran hingga H+7 dan Idul Adha dari H-7 s.d. H+5.
2. **Hari persiapan pameran (`H-7`) tidak di-flag:** Baris `label_acara` berisi `"(persiapan)"` memiliki `flag_acara_bi=False`, padahal penjualan empirisnya naik rata-rata **`2,26×`** (`n = 95`). Karena tidak ditandai sebagai event, hari-hari ini mencemari rata-rata "hari normal" bulan Juli–Agustus sehingga `v1` mengira Agustus adalah bulan normal yang sangat ramai.
3. **Idul Adha memang memiliki lonjakan nyata sebelum hari raya:** Pada H-7 s.d. H-1 (`pra_adha`), penjualan naik rata-rata **`1,75×`** (`n = 35`), lalu turun tajam ke **`0,38×–0,40×`** pada H0 s.d. H+5. Masalah di `v1` bukan klaim kenaikan yang palsu, melainkan flag-nya hanya menandai H0.
4. **Event bertumpuk bersifat sub-multiplikatif:** Pada kalender, rata-rata faktor saat Ramadan + Pra-Lebaran + Pameran BI bersamaan tidak berlipat ganda penuh secara perkalian bebas. Model log-aditif yang menyalakan beberapa fase bersamaan akan melebih-lebihkan perkiraan.
5. **Noise harian sangat tinggi:** Sekitar **33%** observasi hari kerja (`Senin–Jumat`) bernilai `0` dan **77%** observasi hari `Minggu` bernilai `0`. Akibatnya WAPE harian seluruh model berada di rentang `75–85%`, sehingga **WAPE mingguan (`weekly_wape_pct`)** lebih tepat dan bermakna dijadikan metrik evaluasi utama bagi kebutuhan perencanaan produksi Owner.

---

## Fase 3 — Perbaikan yang Diterapkan (`v2`: `poisson_glm_event_phase_v2`)

Model `v2` mengganti LightGBM pohon keputusan dengan **Dekomposisi Poisson GLM (`log link`)**:

$$\hat{y}_{p, d, t} = \exp\big(\text{base\_log}_{p, d} + \text{log\_lift}_{p, \text{phase}(t)}\big)$$

1. **Base demand bebas overfitting `bulan`:** Menggunakan 35 parameter `produk × hari_dalam_minggu (Senin–Minggu)` tanpa fitur `bulan`, tren linear, atau Fourier musiman (eksperimen menunjukkan penambahan `bulan`/tren/Fourier tidak meningkatkan akurasi pada data 2 tahun dan berisiko overfitting).
2. **10 fase event eksplisit dengan encoding *dominant-phase*:** Dari `sagumi_kalender_harian.csv` diturunkan 10 fase saling lepas (`ramadan_reguler`, `pra_lebaran_awal` H-14..H-8, `pra_lebaran_puncak` H-7..H-1, `lebaran_libur` H0..H+3, `pasca_lebaran` H+4..H+7, `pra_adha` H-7..H-1, `adha_libur` H0..H+2, `pasca_adha` H+3..H+5, `acara_persiapan` H-7, `acara_hari_h`). Satu tanggal hanya boleh aktif di satu fase dominan (`libur > pra-lebaran > acara > pra-adha > persiapan > ramadan_reguler`) sehingga tidak terjadi penggandaan lift palsu.
3. **Ridge shrinkage terkalibrasi per produk vs pooled:** Fase demand naik yang datanya cukup (`ramadan_reguler`, `pra_lebaran_awal`, `pra_lebaran_puncak`, `pra_adha`, `acara_persiapan`, `acara_hari_h`) mempelajari penyimpangan per produk dengan ridge penalty kuat (`INTERACTION_SCALE = 0.25`, `alpha = 0.01`). Fase libur/pemulihan memakai satu lift gabungan (*pooled*) karena jumlah harinya sedikit.
4. **Netralisasi fase tidak reliabel (`pasca_lebaran`):** Estimasi data mentah untuk `pasca_lebaran` (`1,605×`) hanya didukung **3 tanggal teramati** (`n = 15`), sehingga pada serving `log_lift["pasca_lebaran"]` dinetralkan ke `0.0` (`×1,0`) agar tidak membiaskan simulasi pasca-Lebaran.
5. **Jendela durasi event realistis di `forecast_service.py`:** Skenario simulasi menyalakan fase secara berurutan sesuai durasi realistis mulai dari `start_date`:
   - `normal`: tanpa fase event.
   - `pameran_bi`: hari `0..6` `acara_persiapan`, hari `7..11` `acara_hari_h` (5 hari), hari `12+` kembali normal.
   - `awal_ramadan`: `0..15` `ramadan_reguler`, `16..22` `pra_lebaran_awal`, `23..29` `pra_lebaran_puncak`, `30..33` `lebaran_libur`, `34..37` `pasca_lebaran` (dinetralkan).
   - `menjelang_lebaran`: `0..6` `pra_lebaran_awal`, `7..13` `pra_lebaran_puncak`, `14..17` `lebaran_libur`, `18..21` `pasca_lebaran` (dinetralkan), `22+` normal.
   - `menjelang_idul_adha`: `0..6` `pra_adha`, `7..9` `adha_libur`, `10..12` `pasca_adha`, `13+` normal.
   - Nilai `event_mode` lama (`ramadan`, `pra_idul_fitri`, `idul_fitri`, `idul_adha`, `acara_bi`) tetap diterima lewat alias kompatibel di schema & service.
6. **Artefak lebih ringan 96% (`10,8 KB` vs `300 KB`):** Serving cukup mengevaluasi `math.exp(base_z + lift_z)` murni dengan stdlib Python (**0 dependency tambahan**), dengan parity `max_abs_diff = 1.42e-13` terhadap `sklearn.PoissonRegressor`.

---

## Fase 4 — Perbandingan Hasil Before (`v1`) vs After (`v2`)

### 1. Evaluasi Time-Based Split (Target: `y_tercatat`)

> Metrik utama yang direkomendasikan untuk perencanaan stok adalah **WAPE Mingguan (`weekly_wape_pct`)** dan **Bias (%)**; metrik harian dicantumkan sebagai pembanding noise data.

**Validasi (Jul–Sep 2026, periode padat pameran BI):**

| Model | WAPE Mingguan | Bias | MAE Harian | RMSE Harian | WAPE Harian | WAPE Hari Event | MASE |
|---|---:|---:|---:|---:|---:|---:|---:|
| `seasonal_naive_m7` (Baseline) | `76,49%` | `-70,37%` | `46,78` | `76,08` | `85,06%` | `85,54%` | `1,19` |
| `v1_lightgbm_calendar_l2` | `55,51%` | `-21,67%` | `42,78` | `62,76` | `77,78%` | `74,74%` | `1,09` |
| **`poisson_glm_event_phase_v2` (Terpilih)** | **`47,63%`** | **`-14,84%`** | **`41,15`** | **`59,46`** | **`74,83%`** | **`69,51%`** | **`1,05`** |

**Hold-out Test (Okt–Des 2026, periode tanpa event):**

| Model | WAPE Mingguan | Bias | MAE Harian | RMSE Harian | WAPE Harian | MASE |
|---|---:|---:|---:|---:|---:|---:|
| `seasonal_naive_m7` (Baseline) | `80,81%` | `+16,73%` | `35,45` | `46,43` | `115,26%` | `0,83` |
| `v1_lightgbm_calendar_l2` | `61,60%` | `-14,54%` | `25,86` | `34,40` | `84,09%` | `0,61` |
| **`poisson_glm_event_phase_v2` (Terpilih)** | **`59,59%`** | **`-6,97%`** | **`25,50`** | **`32,46`** | **`82,90%`** | **`0,60`** |

**Rolling-Origin Per Kuartal 2026 (`WAPE Mingguan`, menang 4/4 kuartal):**

| Kuartal | `seasonal_naive_m7` | `v1_lightgbm_calendar_l2` | **`poisson_glm_event_phase_v2`** |
|---|---:|---:|---:|
| Q1 2026 (`2026-01-01`) | `72,46%` | `63,55%` | **`60,75%`** |
| Q2 2026 (`2026-04-01`) | `141,75%` | `69,61%` | **`59,23%`** |
| Q3 2026 (`2026-07-01`) | `76,49%` | `55,51%` | **`47,63%`** |
| Q4 2026 (`2026-10-01`) | `80,81%` | `61,60%` | **`59,59%`** |

### 2. Faktor Pengali (Lift) Fase Event yang Dipelajari (`v2`)

| Fase Event | Biskuit Cokelat | Crispy Brownies | Chips Kelor | Biskuit Mete | Teng-Teng Mete | Catatan |
|---|---:|---:|---:|---:|---:|---|
| `ramadan_reguler` | `0,92×` | `0,91×` | `1,27×` | `1,08×` | `1,03×` | Per produk |
| `pra_lebaran_awal` (H-14..H-8) | `3,69×` | `2,06×` | `1,17×` | `2,45×` | `1,13×` | Per produk |
| `pra_lebaran_puncak` (H-7..H-1) | `3,97×` | `4,46×` | `3,34×` | `3,50×` | `3,30×` | Per produk |
| `lebaran_libur` (H0..H+3) | `0,42×` | `0,42×` | `0,42×` | `0,42×` | `0,42×` | Pooled |
| `pasca_lebaran` (H+4..H+7) | *`1,61×` → **`1,00×`*** | *`1,00×`* | *`1,00×`* | *`1,00×`* | *`1,00×`* | **Dinetralkan** (hanya 3 tgl) |
| `pra_adha` (H-7..H-1) | `1,88×` | `2,27×` | `1,46×` | `1,49×` | `1,37×` | Per produk |
| `adha_libur` (H0..H+2) | `0,41×` | `0,41×` | `0,41×` | `0,41×` | `0,41×` | Pooled |
| `pasca_adha` (H+3..H+5) | `0,45×` | `0,45×` | `0,45×` | `0,45×` | `0,45×` | Pooled |
| `acara_persiapan` (H-7) | `2,79×` | `2,64×` | `1,83×` | `1,89×` | `1,86×` | Per produk |
| `acara_hari_h` | `2,64×` | `3,87×` | `1,73×` | `2,43×` | `1,33×` | Per produk |

### 3. Kewajaran Simulasi Lintas Bulan (`2027`, Total 5 Produk dalam Bungkus)

Perbandingan rasio total prediksi terhadap skenario `normal` pada bulan Januari, Juni, Agustus, dan Desember:

| Skenario | `v1` 7 Hari (Jan / Jun / Agu / Des) | **`v2` 7 Hari (Semua Bulan)** | `v1` 30 Hari (Jan / Jun / Agu / Des) | **`v2` 30 Hari (Jan..Des)** |
|---|---|---|---|---|
| `normal` | `939` / `861` / **`1.710`** / `946` (`1,00×`) | **`1.021` (`1,00×`)** | `4.013` / `3.678` / `7.246` / `4.083` (`1,00×`) | **`4.259–4.434` (`1,00×`)** |
| `pameran_bi` | `2,87×` / **`4,04×`** / `1,49×` / `2,31×` | **`2,30×` (`2.350`)** | `2,89×` / `4,07×` / `1,49×` / `2,31×` | **`1,54×–1,62×`** (`6.662–7.172`) |
| `awal_ramadan` | `1,35×` / `1,35×` / `1,10×` / `1,24×` | **`1,02×` (`1.041`)** | `1,36×` / `1,35×` / `1,09×` / `1,24×` | **`1,93×–1,97×`** (`8.399–8.570`) |
| `menjelang_lebaran` | `2,56×` / `2,77×` / `1,64×` / `2,56×` | **`2,17×` (`2.219`)** | `2,57×` / `2,78×` / `1,64×` / `2,56×` | **`1,84×–1,89×`** (`8.047–8.219`) |
| `menjelang_idul_adha` | `1,00×` *(tidak efek)* | **`1,79×` (`1.826`)** | `1,00×` *(tidak efek)* | **`1,06×–1,08×`** (`4.587–4.734`) |

**Ringkasan dampak perbaikan `v2`:**
- Anomali "bulan sepi Juni > Desember" dan lonjakan palsu bulan normal Agustus (`1.710`) hilang sepenuhnya.
- Simulasi `30 hari` tidak lagi menggandakan event selama 30 hari penuh—rasio `pameran_bi` turun wajar dari `2,30×` (7 hari) menjadi `1,54–1,62×` (30 hari), dan `menjelang_idul_adha` turun wajar dari `1,79×` (7 hari) menjadi `1,06–1,08×` (30 hari) karena memperhitungkan hari libur setelah hari raya.
- Model wajib dievaluasi dan dikalibrasi ulang setelah data transaksi live di tabel `orders` Supabase cukup untuk periode musiman nyata UMKM Sagumi.

### 4. Uji Ketahanan Data Hilang (`realistis` vs `lengkap`) & Rencana Pengembangan Kanal

Untuk memastikan model `v2` tidak rapuh terhadap ~`45%` baris `tidak_ada_catatan` pada `sagumi_harian_realistis.csv`, dilakukan uji banding terhadap dataset penuh `sagumi_harian_lengkap.csv` (`0%` missing) dengan mengevaluasi keduanya pada *ground truth* lengkap (`n = 460` baris per split):

| Split Evaluasi (*Ground Truth* Lengkap) | Dilatih di `realistis` *(45% hilang)* | Dilatih di `lengkap` *(0% hilang)* | Selisih Simulasi 30 Hari (`Jan 2027`) |
|---|---|---|---|
| **Validasi Jul–Sep 2026** (WAPE Mingguan / MAE) | `44,45%` / `35,95` | `46,61%` / `36,05` | `normal`: `-1,8%` · `awal_ramadan`: `-2,9%` |
| **Hold-out Test Okt–Des 2026** (WAPE Mingguan / MAE) | `47,19%` / `27,59` | `47,38%` / `27,54` | `menjelang_lebaran`: `-3,2%` · `menjelang_idul_adha`: `-5,8%` · `pameran_bi`: `+6,9%` |

**Kesimpulan & Rencana Pengembangan Lanjutan (*Zero-Friction*):**
- Struktur Poisson GLM `v2` tetap stabil meski `45%` catatan hilang, sehingga estimasi saat ini andal sebagai baseline transisi.
- Seiring transaksi masuk otomatis ke tabel `orders` Supabase, ketergantungan pada data historis sintetis yang bolong `45%` akan berkurang dan kalibrasi dapat mengikuti volume nyata toko.
- Jika ke depan mitra toko juga bertransaksi lewat web, pemisahan kanal **restock mitra** vs **penjualan satuan** dirancang **tanpa membebani pembeli maupun Owner** (*zero-friction*): (1) deteksi perilaku otomatis di pipeline DS berbasis frekuensi *repeat order* `customer_phone` + median `qty`, dan (2) daftar 18 nomor HP mitra (*setup* sekali di backend).
