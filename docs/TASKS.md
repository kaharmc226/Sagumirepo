# Tasks & Sprint Checklist — Sagumi (A26-CS277)

> Master spreadsheet-style checklist for **Sprint 0–4**.
> Check off (`[x]`) only when the **Definition of Done (DoD)** is met and merged into `dev`.
> Branch convention: `feat/<id>-<slug>` (see [CONTRIBUTING.md](CONTRIBUTING.md)).

---

## Sprint 0 — Fondasi (before 19 Nov)

| Done | ID | Task | PIC | Depends | Details |
|---|---|---|---|---|---|
| `[x]` | `OPS-01` | Finalisasi & submit Project Plan + fakta integritas | Kahar | — | [View](#ops-01) |
| `[x]` | `OPS-02` | Isi logbook Checkpoint 1 | Semua | — | [View](#ops-02) |
| `[ ]` | `OPS-03` | Ajukan request advisor | Kahar | `OPS-01` | [View](#ops-03) |
| `[x]` | `OPS-04` | Setup monorepo GitHub + branch rules + README skeleton | Kahar | — | [View](#ops-04) |
| `[x]` | `OPS-05` | Kontrak API v1 (`API_CONTRACT.md`, FS↔AE↔DS) | Kahar / Al-Fath / Raffi | — | [View](#ops-05) |
| `[x]` | `OPS-06` | Mockup web interaktif di `apps/web`: katalog, checkout, tracking, dashboard | Kahar / Annisa | — | [View](#ops-06) |
| `[ ]` | `OPS-07` | Minta data penjualan + katalog + FAQ ke Owner | Rezki / Kahar | — | [View](#ops-07) |
| `[x]` | `OPS-08` | Setup Supabase (DB + bucket `payment-proofs`) | Kahar | — | [View](#ops-08) |
| `[x]` | `OPS-09` | Skeleton FastAPI + `/health` + OpenAPI docs | Al-Fath | — | [View](#ops-09) |
| `[x]` | `OPS-10` | Pipeline deploy awal (Vercel + Render) | Kahar | `OPS-04` | [View](#ops-10) |

---

## Sprint 1 — Fondasi Teknis & Data (19–25 Nov)

> **Milestone:** Katalog live dari DB, intent model v1, basis analytics siap.

| Done | ID | Task | PIC | Depends | Details |
|---|---|---|---|---|---|
| `[x]` | `FE-01` | Setup React + Vite + Tailwind + shadcn, routing, layout | Annisa | `OPS-06` | [View](#fe-01) |
| `[x]` | `FE-02` | Komponen dasar: button, input, card, toast, loader | Annisa | `FE-01` | [View](#fe-02) |
| `[x]` | `FE-03` | Halaman katalog + detail produk (mock → API) | Annisa | `BE-03` | [View](#fe-03) |
| `[x]` | `BE-01` | Setup Express + struktur + error middleware + CORS + Joi | Kahar | `OPS-05` | [View](#be-01) |
| `[x]` | `BE-02` | Skema DB + seed katalog | Kahar | `OPS-08` | [View](#be-02) |
| `[x]` | `BE-03` | `GET /api/v1/products` & `/:slug` | Kahar | `BE-02` | [View](#be-03) |
| `[ ]` | `DS-01` | Ekstraksi & wrangling data penjualan | Rezki | `OPS-07` | [View](#ds-01) |
| `[ ]` | `DS-02` | Pertanyaan bisnis + data dictionary | Rezki | `DS-01` | [View](#ds-02) |
| `[ ]` | `DS-03` | Agregasi harian (analytics & forecast basis) | Fatih | `DS-01` | [View](#ds-03) |
| `[ ]` | `DS-04` | Dataset intent (≥4 kelas) + augmentasi + split | Fatih | `OPS-07` | [View](#ds-04) |
| `[ ]` | `AI-01` | Eksperimen intent: LinearSVC vs LogReg | Raffi | `DS-04` | [View](#ai-01) |
| `[x]` | `AI-02` | FastAPI `/classify-intent` + docs | Al-Fath | `AI-01`, `OPS-09` | [View](#ai-02) |
| `[x]` | `AI-03` | Prompt template chatbot + knowledge base FAQ | Al-Fath | `OPS-07` | [View](#ai-03) |
| `[x]` | `AI-04` | Integrasi Gemini dasar via FastAPI `/chat` | Al-Fath | `AI-03`, `OPS-09` | [View](#ai-04) |

---

## Sprint 2 — Alur Pelanggan End-to-End (26 Nov–2 Des)

> **Milestone:** Pelanggan bisa memesan, upload bukti, dapat ID, tracking; chatbot v1 aktif.

| Done | ID | Task | PIC | Depends | Details |
|---|---|---|---|---|---|
| `[x]` | `BE-04` | Upload bukti bayar ke Supabase Storage + validasi | Kahar | `OPS-08` | [View](#be-04) |
| `[x]` | `BE-05` | `POST /api/v1/orders` (Joi, hitung server, `reference_code`) | Kahar | `BE-03`, `BE-04` | [View](#be-05) |
| `[x]` | `BE-06` | `GET /api/v1/orders/track/:referenceCode` (field aman saja) | Kahar | `BE-05` | [View](#be-06) |
| `[x]` | `FE-04` | Form checkout + ringkasan harga + validasi client | Annisa | `BE-05` | [View](#fe-04) |
| `[x]` | `FE-05` | Upload bukti bayar + state proses/berhasil/gagal | Annisa | `BE-04` | [View](#fe-05) |
| `[x]` | `FE-06` | Halaman sukses (ID Referensi) + halaman tracking | Annisa | `BE-06` | [View](#fe-06) |
| `[ ]` | `AI-05` | Refine model intent v2 (class balance, hyperparameter) | Raffi | `AI-02` | [View](#ai-05) |
| `[ ]` | `FE-10` | Chat widget UI (state, render jawaban, error/loading) | Annisa | `OPS-05`, `FE-02` | [View](#fe-10) |
| `[x]` | `AI-06` | Endpoint `/api/v1/chat` (Express → FastAPI) + intent routing | Al-Fath | `AI-04`, `BE-01` | [View](#ai-06) |
| `[ ]` | `AI-07` | Guardrail refusal + uji ≥10 out-of-context | Al-Fath | `AI-06` | [View](#ai-07) |
| `[ ]` | `DS-05` | Rekomendasi bisnis awal dari data | Rezki | `DS-02` | [View](#ds-05) |
| `[ ]` | `QA-00` | Uji integrasi katalog → checkout → tracking | Annisa / Kahar | `FE-06` | [View](#qa-00) |

---

## Sprint 3 — Dashboard Owner & Integrasi Penuh (3–9 Des)

> **Milestone:** Seluruh alur utama terhubung & berjalan di staging.

| Done | ID | Task | PIC | Depends | Details |
|---|---|---|---|---|---|
| `[x]` | `BE-07` | Auth JWT login Owner + proteksi route admin | Kahar | `BE-01` | [View](#be-07) |
| `[x]` | `BE-08` | Admin orders: list FIFO, filter, detail, `PATCH status` + history | Kahar | `BE-05`, `BE-07` | [View](#be-08) |
| `[x]` | `BE-09` | Analytics endpoints (summary, sales-trend) | Kahar | `DS-03` | [View](#be-09) |
| `[x]` | `FE-07` | Halaman login Owner | Annisa | `BE-07` | [View](#fe-07) |
| `[x]` | `FE-08` | Dashboard antrian (list, detail, preview bukti, update status) | Annisa | `BE-08` | [View](#fe-08) |
| `[x]` | `FE-09` | Chart Recharts + halaman analytics + filter tanggal/produk | Annisa | `BE-09` | [View](#fe-09) |
| `[ ]` | `AI-09` | RAG: embedding katalog/FAQ + FAISS + integrasi `/chat` | Raffi | `AI-06`, `AI-03` | [View](#ai-09) |
| `[ ]` | `AI-10` | Deploy & hardening service FastAPI (classify + chat) | Al-Fath | `AI-02`, `AI-06` | [View](#ai-10) |
| `[ ]` | `DS-06` | Model forecast stok (MA vs regresi) + MAE/RMSE | Fatih | `DS-03` | [View](#ds-06) |
| `[ ]` | `DS-07` | Integrasi forecast → endpoint + chart | Fatih / Kahar | `DS-06`, `BE-09` | [View](#ds-07) |
| `[ ]` | `DS-08` | Analisis tren final + rekomendasi | Rezki | `DS-05` | [View](#ds-08) |
| `[ ]` | `OPS-11` | Integrasi FE–BE–AI end-to-end (staging) | Semua | All | [View](#ops-11) |

---

## Sprint 4 — Uji, Perbaiki, Deploy, Dokumentasi (10–16 Des)

> **Milestone:** Aplikasi ter-deploy, teruji, terdokumentasi, demo & feedback UMKM selesai.

| Done | ID | Task | PIC | Depends | Details |
|---|---|---|---|---|---|
| `[ ]` | `QA-01` | Uji E2E sesuai checklist | Semua | `OPS-11` | [View](#qa-01) |
| `[ ]` | `QA-02` | Uji input invalid, upload salah, AI down | Kahar / Annisa | `QA-01` | [View](#qa-02) |
| `[ ]` | `QA-03` | Uji responsif HP & desktop | Annisa | `QA-01` | [View](#qa-03) |
| `[ ]` | `QA-04` | Uji relevansi chatbot + refusal | Al-Fath | `AI-09` | [View](#qa-04) |
| `[ ]` | `QA-05` | Verifikasi angka analytics/forecast vs DB | Rezki / Fatih | `FE-09` | [View](#qa-05) |
| `[ ]` | `BE-10` | Hardening: rate limit chat, validasi tambahan, CORS produksi | Kahar | `QA-02` | [View](#be-10) |
| `[ ]` | `OPS-12` | Deploy final + env produksi | Kahar | `QA-01` | [View](#ops-12) |
| `[ ]` | `OPS-13` | README lengkap (arsitektur, API, model, data, design rationale) | Kahar (koord.) | All | [View](#ops-13) |
| `[ ]` | `OPS-14` | User Guide Owner | Annisa | `FE-08` | [View](#ops-14) |
| `[ ]` | `OPS-15` | Skenario demo + sesi demo UMKM + catat feedback | Kahar | `OPS-12` | [View](#ops-15) |
| `[ ]` | `OPS-16` | Isi logbook Checkpoint 3 | Semua | — | [View](#ops-16) |

---

## Optional / Side Quest (only if Sprint 3 finishes early)

| Done | ID | Task | PIC | Depends | Details |
|---|---|---|---|---|---|
| `[ ]` | `AI-11` | Model sentimen keluhan (≥2 kelas) | Raffi | `AI-05` | [View](#ai-11) |
| `[ ]` | `AI-12` | Eksperimen SLM/LLM open-source lokal untuk generation | Al-Fath | `AI-09` | [View](#ai-12) |
| `[ ]` | `FE-11` | Simpan riwayat ID pesanan terakhir (`localStorage`) sebagai tombol preset di `/track` | Annisa | `FE-06` | [View](#fe-11) |
| `[x]` | `BE-11` | CRUD produk & stok admin (`/api/v1/admin/products`), upload foto 800×800 WebP, & sinkronisasi stok checkout/batal | Kahar | `BE-05`, `BE-07` | [View](#be-11) |
| `[x]` | `FE-12` | Halaman Owner `Produk & Stok` (`/admin/products`) + uploader foto + sinkronisasi stok katalog/checkout | Kahar / Annisa | `BE-11`, `FE-08` | [View](#fe-12) |

---

## Task Details & Definition of Done (DoD)

> Format ringkas per task: **File terkait** (file yang diubah/dibuat), **Kontrak** (rujukan `API_CONTRACT.md`), **Langkah inti** (poin pekerjaan utama), dan **DoD & Cara cek** (kriteria selesai yang terukur).
> Task yang sudah `[x]` dibiarkan ringkas; detail lengkap difokuskan ke task `[ ]` agar cepat dipindai.

### Sprint 0

#### OPS-01
- **Task:** Finalisasi & submit Project Plan + fakta integritas
- **PIC:** Kahar (leader)
- **DoD:** Ter-submit sebelum 15 Nov 23:59

#### OPS-02
- **Task:** Isi logbook Checkpoint 1
- **PIC:** Semua
- **DoD:** Semua anggota terisi

#### OPS-03
- **Task:** Ajukan request advisor
- **PIC:** Kahar (leader) | **Depends:** `OPS-01`
- **Langkah inti:**
  - Isi dan kirim form pengajuan advisor sesuai panduan program.
  - Simpan bukti/tangkapan layar konfirmasi pengajuan untuk arsip tim.
- **DoD & Cara cek:** Form terkirim dan konfirmasi pengajuan dibagikan ke grup tim.

#### OPS-04
- **Task:** Setup monorepo GitHub + branch rules + README skeleton
- **PIC:** Kahar
- **DoD:** Repo siap, branch `main`/`dev` & rules aktif, README tersedia

#### OPS-05
- **Task:** Kontrak API v1 (FS↔AE↔DS)
- **PIC:** Kahar / Al-Fath / Raffi
- **DoD:** `docs/API_CONTRACT.md` disetujui 3 track

#### OPS-06
- **Task:** Mockup web interaktif di `apps/web`: katalog, checkout, tracking, dashboard owner + login + analytics (menggantikan Figma)
- **PIC:** Kahar / Annisa
- **DoD:** Halaman mockup berjalan di `apps/web` (`npm run dev:web`)

#### OPS-07
- **Task:** Minta data penjualan + katalog + FAQ ke Owner
- **PIC:** Rezki / Kahar
- **File terkait:** `services/ai/data/README.md` (aturan privasi data)
- **Langkah inti:**
  - Minta ekspor/catatan penjualan historis, daftar varian/harga produk terbaru, dan pertanyaan yang sering ditanyakan pembeli.
  - Simpan file mentah di Google Drive tim (**jangan commit data pribadi pelanggan** seperti nama/no. HP/alamat ke repo Git).
- **DoD & Cara cek:** Link data mentah tersedia di grup tim dan ringkasan katalog + FAQ + format data penjualan terdokumentasi.

#### OPS-08
- **Task:** Setup Supabase (DB + bucket `payment-proofs`)
- **PIC:** Kahar
- **DoD:** Koneksi & env tersimpan aman

#### OPS-09
- **Task:** Skeleton FastAPI + `/health` + OpenAPI docs
- **PIC:** Al-Fath | **Branch:** `feat/OPS-09-fastapi-skeleton`
- **DoD:** Service jalan lokal, `/docs` terbuka

#### OPS-10
- **Task:** Pipeline deploy awal (Vercel + Render)
- **PIC:** Kahar | **Depends:** `OPS-04`
- **DoD:** URL staging aktif

### Sprint 1

#### FE-01
- **Task:** Setup React + Vite + Tailwind + shadcn, routing, layout
- **PIC:** Annisa | **Depends:** `OPS-06` | **Branch:** `feat/FE-01-init-web-shell`
- **DoD:** App jalan (`npm run dev:web`), navigasi dasar OK

#### FE-02
- **Task:** Komponen dasar: button, input, card, toast, loader
- **PIC:** Annisa | **Depends:** `FE-01` | **Branch:** `feat/FE-02-ui-primitives`
- **DoD:** Daftar komponen siap pakai

#### FE-03
- **Task:** Halaman katalog + detail produk (mock → API)
- **PIC:** Annisa | **Depends:** `BE-03` | **Branch:** `feat/FE-03-catalog-page`
- **DoD:** Data dari `GET /api/v1/products` tampil rapi

#### BE-01
- **Task:** Setup Express + struktur + error middleware + CORS + Joi
- **PIC:** Kahar | **Depends:** `OPS-05` | **Branch:** `feat/BE-01-express-setup`
- **DoD:** Server jalan, error konsisten

#### BE-02
- **Task:** Skema DB + seed katalog
- **PIC:** Kahar | **Depends:** `OPS-08` | **Branch:** `feat/BE-02-db-schema-seed`
- **DoD:** Tabel + data produk masuk Supabase

#### BE-03
- **Task:** `GET /api/v1/products` & `/:slug`
- **PIC:** Kahar | **Depends:** `BE-02` | **Branch:** `feat/BE-03-products-api`
- **DoD:** Response sesuai `docs/API_CONTRACT.md`

#### DS-01
- **Task:** Ekstraksi & wrangling data penjualan
- **PIC:** Rezki | **Depends:** `OPS-07` | **Branch:** `feat/DS-01-sales-wrangling`
- **File terkait:** notebook baru di `services/ai/notebooks/`, output bersih di `services/ai/data/processed/`
- **Langkah inti:**
  - Bersihkan data penjualan dari Owner (standarisasi tanggal, nama produk, angka qty/omzet, tangani missing value & duplikat).
  - Hapus seluruh kolom PII (nama, no. HP, alamat pelanggan) sesuai aturan di `services/ai/data/README.md`.
- **DoD & Cara cek:** Notebook jalan bersih dari atas ke bawah dan menghasilkan dataset anonim di `services/ai/data/processed/` (< 5 MB).

#### DS-02
- **Task:** Pertanyaan bisnis + data dictionary
- **PIC:** Rezki | **Depends:** `DS-01` | **Branch:** `docs/DS-02-data-dictionary`
- **File terkait:** `services/ai/data/data_dictionary.md` (file baru)
- **Langkah inti:**
  - Susun daftar pertanyaan bisnis utama (produk terlaris, tren harian/mingguan, estimasi stok).
  - Dokumentasikan nama kolom, tipe data, satuan, contoh nilai, dan aturan filter (misal status `DIBATALKAN` dikecualikan) untuk setiap file di `data/processed/`.
- **DoD & Cara cek:** File `services/ai/data/data_dictionary.md` terisi lengkap dan kolomnya cocok 100% dengan output `DS-01` & `DS-03`.

#### DS-03
- **Task:** Agregasi harian (analytics & forecast basis)
- **PIC:** Fatih | **Depends:** `DS-01` | **Branch:** `feat/DS-03-daily-aggregation`
- **File terkait:** notebook di `services/ai/notebooks/`, output `services/ai/data/processed/daily_sales.csv` (file baru)
- **Langkah inti:**
  - Agregasi transaksi per hari per produk dengan kolom: `date`, `product_id`/`product_name`, `total_orders`, `total_qty`, `total_revenue`.
  - Isi hari tanpa penjualan dengan `0` agar deret waktu konsisten dan kecualikan transaksi yang dibatalkan.
- **DoD & Cara cek:** File `services/ai/data/processed/daily_sales.csv` tersedia, bebas NaN, dan siap dipakai untuk `BE-09` & `DS-06`.

#### DS-04
- **Task:** Dataset intent (≥4 kelas) + augmentasi + split
- **PIC:** Fatih | **Depends:** `OPS-07` | **Branch:** `feat/DS-04-intent-dataset`
- **File terkait:** `services/ai/data/processed/intent_synthetic_v0.csv` (acuan awal), `services/ai/data/processed/intent_v1.csv` (file baru)
- **Langkah inti:**
  - Kumpulkan 150–300 kalimat pelanggan (nyata teranonimkan + augmentasi) dengan kolom `text,intent` untuk 4 kelas wajib: `tanya_produk`, `pemesanan`, `keluhan`, `lain_lain`.
  - Pastikan tidak ada duplikat antar split; pisahkan train/test 80/20 secara stratified sebelum tuning.
- **DoD & Cara cek:** Dataset `intent_v1.csv` valid (4 kelas seimbang, tanpa leakage) dan bisa dibaca langsung oleh `services/ai/training/train_intent.py`.

#### AI-01
- **Task:** Eksperimen intent: LinearSVC vs LogReg
- **PIC:** Raffi | **Depends:** `DS-04` | **Branch:** `feat/AI-01-intent-baseline`
- **File terkait:** `services/ai/training/train_intent.py`, model output di `services/ai/models/`
- **Langkah inti:**
  - Jalankan perbandingan Logistic Regression vs LinearSVC pada dataset `DS-04` menggunakan `train_intent.py` (TF-IDF word + char).
  - Catat tabel perbandingan akurasi, macro-F1, dan alasan pemilihan model terbaik.
- **DoD & Cara cek:** Hasil evaluasi tercetak/tercatat di PR atau `services/ai/README.md` dan file model `.joblib` tersimpan rapi.

#### AI-02
- **Task:** FastAPI `/classify-intent` + docs
- **PIC:** Al-Fath | **Depends:** `AI-01`, `OPS-09` | **Branch:** `feat/AI-02-classify-endpoint`
- **DoD:** Endpoint teruji (Postman / `/docs`)

#### AI-03
- **Task:** Prompt template chatbot + knowledge base FAQ
- **PIC:** Al-Fath | **Depends:** `OPS-07` | **Branch:** `feat/AI-03-prompts-faq`
- **File terkait:** `services/ai/prompts/system_prompt.txt`, `services/ai/rag/faqs_seed.json`
- **DoD:** Draf prompt gaya Sagumi + 25 entri FAQ/produk terstruktur (sudah merge di PR #9)

#### AI-04
- **Task:** Integrasi Gemini dasar via FastAPI `/chat`
- **PIC:** Al-Fath | **Depends:** `AI-03`, `OPS-09` | **Branch:** `feat/AI-04-gemini-chat`
- **File terkait:** `services/ai/app/routers/chat.py`, `services/ai/app/services/chat_service.py`, `services/ai/app/config.py`
- **Kontrak:** [API_CONTRACT.md §4.3](API_CONTRACT.md#43-generatif-chatbot-rag--gemini--guardrail)
- **Langkah inti:**
  - Verifikasi pemanggilan Gemini API dengan `GEMINI_API_KEY` aktif di `.env` (bukan hanya mode fallback lokal).
  - Pastikan `history` percakapan (maks 6 pesan) terkirim dengan benar dan error/timeout Gemini mengembalikan HTTP `503 AI_SERVICE_UNAVAILABLE`.
- **DoD & Cara cek:** Request `POST /chat` via Swagger `/docs` mengembalikan jawaban generatif alami beserta `sources`, dan simulasi API key invalid mengembalikan `503`.

### Sprint 2

#### BE-04
- **Task:** Upload bukti bayar ke Supabase Storage + validasi tipe/ukuran
- **PIC:** Kahar | **Depends:** `OPS-08` | **Branch:** `feat/BE-04-upload-payment-proof`
- **DoD:** Endpoint upload + URL aman

#### BE-05
- **Task:** `POST /api/v1/orders` (Joi, hitung server, `reference_code`)
- **PIC:** Kahar | **Depends:** `BE-03`, `BE-04` | **Branch:** `feat/BE-05-create-order`
- **DoD:** Order + `order_items` tersimpan, total dihitung ulang di server

#### BE-06
- **Task:** `GET /api/v1/orders/track/:referenceCode` (field aman saja)
- **PIC:** Kahar | **Depends:** `BE-05` | **Branch:** `feat/BE-06-track-order`
- **File terkait:** `apps/api/src/routes/orders.routes.js`, `apps/api/src/controllers/orders.controller.js`
- **Kontrak:** [API_CONTRACT.md §2.3](API_CONTRACT.md#23-pemesanan--pelacakan)
- **Langkah inti:**
  - Ambil data order berdasarkan `reference_code`, sertakan daftar `items` (`order_items`) dan `history` (`order_status_history` urut `created_at ASC`).
  - **Jangan kembalikan** field sensitif (`customer_name`, `customer_phone`, `address`, `payment_proof_url`).
  - Kembalikan `404 NOT_FOUND` jika `reference_code` tidak ditemukan.
- **DoD & Cara cek:** Uji `GET /api/v1/orders/track/:referenceCode` dengan kode valid & invalid; pastikan response sesuai kontrak dan bebas data pribadi pelanggan.

#### FE-04
- **Task:** Form checkout + ringkasan harga + validasi client
- **PIC:** Annisa | **Depends:** `BE-05` | **Branch:** `feat/FE-04-checkout-form`
- **File terkait:** `apps/web/src/pages/CheckoutPage.jsx` (ganti submit mockup), `apps/web/src/lib/api.js`, `apps/web/src/lib/CartContext.jsx`
- **Kontrak:** [API_CONTRACT.md §2.3](API_CONTRACT.md#23-pemesanan--pelacakan) (`POST /api/v1/orders`)
- **Langkah inti:**
  - Ganti simulasi order di `CheckoutPage.jsx` menjadi request `POST /api/v1/orders` memakai item dari `CartContext`.
  - Validasi client sebelum submit: `customer_name`, `customer_phone`, `address` wajib diisi, keranjang tidak kosong, dan bukti bayar (`payment_proof_url` dari `FE-05`) sudah terunggah.
  - Tampilkan state loading saat submit dan petakan error `VALIDATION_ERROR` dari server ke pesan yang jelas.
- **DoD & Cara cek:** Submit form valid membuat order nyata di Supabase dan mengosongkan keranjang; input kosong/invalid diblokir dengan pesan Bahasa Indonesia.

#### FE-05
- **Task:** Upload bukti bayar + state proses/berhasil/gagal
- **PIC:** Annisa | **Depends:** `BE-04` | **Branch:** `feat/FE-05-payment-upload`
- **File terkait:** `apps/web/src/pages/CheckoutPage.jsx`, `apps/web/src/lib/api.js`
- **Kontrak:** [API_CONTRACT.md §2.2](API_CONTRACT.md#22-upload-bukti-bayar) (`POST /api/v1/uploads/payment-proof`)
- **Langkah inti:**
  - Validasi tipe file (`JPG`/`PNG`/`WebP`) dan ukuran maksimal `5 MB` di client sebelum kirim `multipart/form-data` (field `file`).
  - Tampilkan preview gambar serta state mengunggah, berhasil (siap kirim order), dan gagal (dengan tombol coba ulang).
  - Simpan `file_path` dari response server untuk dikirim ke `payment_proof_url` pada `FE-04`.
- **DoD & Cara cek:** Upload gambar valid sukses dan tersimpan di bucket `payment-proofs`; file > 5 MB atau format PDF ditolak dengan pesan error jelas.

#### FE-06
- **Task:** Halaman sukses (ID Referensi) + halaman tracking
- **PIC:** Annisa | **Depends:** `BE-06` | **Branch:** `feat/FE-06-order-tracking-ui`
- **File terkait:** `apps/web/src/pages/CheckoutPage.jsx`, `apps/web/src/pages/TrackingPage.jsx` (ganti `mockData.js`), `apps/web/src/App.jsx`, `apps/web/src/lib/api.js`
- **Kontrak:** [API_CONTRACT.md §2.3](API_CONTRACT.md#23-pemesanan--pelacakan)
- **Langkah inti:**
  - Setelah checkout sukses, tampilkan `reference_code` dengan tombol salin dan tautan langsung ke `/track`.
  - Hubungkan `TrackingPage.jsx` ke `GET /api/v1/orders/track/:referenceCode` (mendukung input manual & query parameter jika ada).
  - Tampilkan ringkasan item, total, timeline `history`, serta pesan ramah saat `404 NOT_FOUND`.
- **DoD & Cara cek:** Kode referensi dari hasil checkout langsung bisa dilacak di `/track` dengan status `MENUNGGU_KONFIRMASI`; kode acak menampilkan state tidak ditemukan.

#### AI-05
- **Task:** Refine model intent v2 (class balance, hyperparameter)
- **PIC:** Raffi | **Depends:** `AI-02` | **Branch:** `feat/AI-05-intent-v2`
- **File terkait:** `services/ai/training/train_intent.py`, `services/ai/training/preprocess.py`, `services/ai/models/`, `services/ai/app/config.py` (update path jika nama model berubah)
- **Langkah inti:**
  - Evaluasi error per kelas (confusion matrix) pada model `AI-01` dan lakukan tuning hyperparameter / `class_weight` pada dataset `DS-04`.
  - Simpan model v2 (`.joblib`) di `services/ai/models/` dan pastikan `intent_service.py` tetap memuatnya dengan lancar.
- **DoD & Cara cek:** Catatan perbandingan F1 sebelum vs sesudah tuning tersedia dan `/classify-intent` memakai model terbaru.

#### FE-10
- **Task:** Chat widget UI (state, render jawaban, error/loading)
- **PIC:** Annisa | **Depends:** `OPS-05`, `FE-02` | **Branch:** `feat/FE-10-chat-widget`
- **File terkait:** `apps/web/src/components/ChatWidget.jsx` (ganti respons mockup), `apps/web/src/lib/api.js`
- **Kontrak:** [API_CONTRACT.md §2.4](API_CONTRACT.md#24-chatbot-pelanggan) (`POST /api/v1/chat`)
- **Langkah inti:**
  - Buat & simpan `session_id` persisten (misal di `localStorage`) agar riwayat percakapan nyambung antar pesan.
  - Ganti balasan mockup di `ChatWidget.jsx` dengan `POST /api/v1/chat`, tampilkan indikator mengetik/loading dan auto-scroll ke pesan terbaru.
  - Tangani error `429 RATE_LIMITED` dan `503 AI_SERVICE_UNAVAILABLE` dengan pesan fallback yang sopan + tombol kirim ulang.
- **DoD & Cara cek:** Chat di web mengirim request ke Express, menampilkan balasan AI dengan rapi, dan tidak crash saat server AI mati (`503`).

#### AI-06
- **Task:** Endpoint `/api/v1/chat` (Express → FastAPI) + intent routing
- **PIC:** Al-Fath *(koordinasi/review dengan Kahar karena menyentuh `apps/api`)* | **Depends:** `AI-04`, `BE-01` | **Branch:** `feat/AI-06-chat-gateway`
- **File terkait:** `apps/api/src/routes/chat.routes.js`, `apps/api/src/controllers/chat.controller.js`, `apps/api/src/validators/chat.validator.js` (file baru), `apps/api/src/app.js`
- **Kontrak:** [API_CONTRACT.md §2.4](API_CONTRACT.md#24-chatbot-pelanggan)
- **Langkah inti:**
  - Validasi `session_id` & `message`, ambil maks 6 pesan terakhir dari tabel `chat_messages` (urut terlama → terbaru).
  - Panggil FastAPI `POST /classify-intent`; jika `intent === "keluhan"` dan `confidence >= 0.6`, langsung balas template arahan menghubungi Owner tanpa memanggil `/chat`.
  - Selain kasus keluhan, panggil FastAPI `POST /chat`, simpan pesan `user` & `assistant` ke `chat_messages`, dan kembalikan `503 AI_SERVICE_UNAVAILABLE` bila FastAPI gagal/timeout.
- **DoD & Cara cek:** Alur pesan `tanya_produk` dan `keluhan` berjalan end-to-end lewat Express dan tercatat di tabel `chat_messages` Supabase.

#### AI-07
- **Task:** Guardrail refusal + uji ≥10 out-of-context
- **PIC:** Al-Fath | **Depends:** `AI-06` | **Branch:** `feat/AI-07-guardrails`
- **File terkait:** `services/ai/prompts/system_prompt.txt`, `services/ai/app/services/chat_service.py`, `services/ai/README.md` / `README.md`
- **Langkah inti:**
  - Perkuat instruksi penolakan sopan di `system_prompt.txt` untuk topik di luar Sagumi (politik, coding, matematika, kompetitor, dll.).
  - Uji minimal 10 pertanyaan out-of-context dan 5 pertanyaan produk normal untuk memastikan tidak ada false refusal.
- **DoD & Cara cek:** Tabel hasil uji ≥10 prompt out-of-context terdokumentasi di README/PR dengan 100% penolakan sopan.

#### DS-05
- **Task:** Rekomendasi bisnis awal dari data
- **PIC:** Rezki | **Depends:** `DS-02` | **Branch:** `docs/DS-05-initial-insights`
- **File terkait:** notebook/laporan ringkas di `services/ai/notebooks/` (atau `docs/`)
- **Langkah inti:**
  - Analisis hasil `DS-01` & `DS-03` untuk menjawab pertanyaan bisnis di `DS-02` (produk paling laris, hari/periode ramai, variasi permintaan).
  - Susun 3–5 poin rekomendasi bisnis awal yang dapat ditindaklanjuti Owner.
- **DoD & Cara cek:** Dokumen/notebook ringkasan insight dibagikan ke tim dan siap dijadikan dasar narasi final di `DS-08`.

#### QA-00
- **Task:** Uji integrasi katalog → checkout → tracking
- **PIC:** Annisa / Kahar | **Depends:** `FE-06`
- **Langkah inti:**
  - Jalankan alur lengkap di browser: buka katalog → tambah ke keranjang → isi checkout + upload bukti → salin kode referensi → lacak pesanan di `/track`.
  - Verifikasi data masuk ke tabel `orders`, `order_items`, `order_status_history`, dan file tersimpan di bucket `payment-proofs`.
- **DoD & Cara cek:** Alur utama lulus tanpa error console/server; jika ada bug, tercatat sebagai issue/catatan PR untuk diperbaiki sebelum Sprint 3.

### Sprint 3

#### BE-07
- **Task:** Auth JWT login Owner + proteksi route admin
- **PIC:** Kahar | **Depends:** `BE-01` | **Branch:** `feat/BE-07-owner-auth`
- **File terkait:** `apps/api/src/routes/auth.routes.js`, `apps/api/src/controllers/auth.controller.js`, `apps/api/src/middleware/auth.js` (file baru), `apps/api/src/app.js`, `apps/api/src/config/env.js`
- **Kontrak:** [API_CONTRACT.md §3.1](API_CONTRACT.md#31-autentikasi)
- **Langkah inti:**
  - Buat `POST /api/v1/auth/login` yang memverifikasi email & password (`bcrypt`) terhadap tabel `owner_users` dan mengembalikan JWT.
  - Buat middleware auth untuk memverifikasi `Authorization: Bearer <token>` pada seluruh route `/api/v1/admin/*` (`401 UNAUTHORIZED` jika tidak ada/kedaluwarsa).
- **DoD & Cara cek:** Login kredensial benar menghasilkan token valid; akses `/api/v1/admin/*` tanpa token ditolak dengan HTTP `401`.

#### BE-08
- **Task:** Admin orders: list FIFO, filter, detail, `PATCH status` + history
- **PIC:** Kahar | **Depends:** `BE-05`, `BE-07` | **Branch:** `feat/BE-08-admin-orders`
- **File terkait:** `apps/api/src/routes/adminOrders.routes.js`, `apps/api/src/controllers/adminOrders.controller.js`, `apps/api/src/validators/adminOrders.validator.js` (file baru), `apps/api/src/app.js`
- **Kontrak:** [API_CONTRACT.md §3.2](API_CONTRACT.md#32-manajemen-antrian-pesanan-fifo)
- **Langkah inti:**
  - `GET /api/v1/admin/orders`: urut default FIFO (`created_at ASC`), dukung filter `?status=...` dan pagination (`page`, `limit` + `meta`).
  - `GET /api/v1/admin/orders/:id`: kembalikan detail pelanggan, item, history, dan **Signed URL** Supabase Storage (berlaku 3600 detik) untuk bukti bayar.
  - `PATCH /api/v1/admin/orders/:id/status`: validasi aturan transisi status (`400 INVALID_STATUS_TRANSITION`), update `orders.status`, dan catat entri baru ke `order_status_history`.
- **DoD & Cara cek:** Urutan antrian FIFO benar, Signed URL bisa dibuka sementara, transisi status ilegal ditolak `400`, dan history tercatat.

#### BE-09
- **Task:** Analytics endpoints (summary, sales-trend)
- **PIC:** Kahar | **Depends:** `DS-03` | **Branch:** `feat/BE-09-analytics-api`
- **File terkait:** `apps/api/src/routes/adminAnalytics.routes.js`, `apps/api/src/controllers/adminAnalytics.controller.js` (file baru), `apps/api/src/app.js`
- **Kontrak:** [API_CONTRACT.md §3.3](API_CONTRACT.md#33-analytics--stock-forecast-dashboard-owner)
- **Langkah inti:**
  - Implementasikan `GET /api/v1/admin/analytics/summary` dan `GET /api/v1/admin/analytics/sales-trend` dengan filter opsional `start_date`, `end_date` (default 30 hari), dan `product_id`.
  - **Aturan wajib:** kecualikan seluruh pesanan berstatus `DIBATALKAN` dari hitungan omzet, jumlah order, rata-rata, dan tren harian.
- **DoD & Cara cek:** Payload JSON sesuai kontrak dan angka total cocok dengan query manual di Supabase SQL Editor.

#### FE-07
- **Task:** Halaman login Owner
- **PIC:** Annisa | **Depends:** `BE-07` | **Branch:** `feat/FE-07-owner-login`
- **File terkait:** `apps/web/src/pages/AdminLoginPage.jsx`, `apps/web/src/components/AdminLayout.jsx`, `apps/web/src/lib/api.js`
- **Kontrak:** [API_CONTRACT.md §3.1](API_CONTRACT.md#31-autentikasi)
- **Langkah inti:**
  - Hubungkan form di `AdminLoginPage.jsx` ke `POST /api/v1/auth/login`, simpan token JWT, dan redirect ke `/admin`.
  - Tambahkan interceptor/header `Authorization: Bearer <token>` di `api.js` serta guard di `AdminLayout.jsx` agar user tanpa token atau saat mendapat `401` otomatis diarahkan ke `/admin/login`.
- **DoD & Cara cek:** Login valid masuk ke `/admin`, login salah menampilkan pesan error, dan akses langsung `/admin` tanpa login terblokir.

#### FE-08
- **Task:** Dashboard antrian (list, detail, preview bukti, update status)
- **PIC:** Annisa | **Depends:** `BE-08` | **Branch:** `feat/FE-08-owner-queue`
- **File terkait:** `apps/web/src/pages/AdminDashboardPage.jsx` (ganti data mockup), `apps/web/src/lib/api.js`
- **Kontrak:** [API_CONTRACT.md §3.2](API_CONTRACT.md#32-manajemen-antrian-pesanan-fifo)
- **Langkah inti:**
  - Tampilkan daftar antrian FIFO dari `GET /api/v1/admin/orders` lengkap dengan filter tab/dropdown status dan pagination.
  - Di panel/modal detail, tampilkan info pelanggan, item pesanan, preview foto `payment_proof_signed_url`, dan kontrol `PATCH /status` sesuai transisi yang sah + input catatan.
- **DoD & Cara cek:** Owner bisa melihat bukti transfer, memproses pesanan berurutan dari atas, dan status langsung berubah baik di dashboard maupun di halaman `/track`.

#### FE-09
- **Task:** Chart Recharts + halaman analytics + filter tanggal/produk
- **PIC:** Annisa | **Depends:** `BE-09` | **Branch:** `feat/FE-09-owner-analytics`
- **File terkait:** `apps/web/src/pages/AdminAnalyticsPage.jsx` (ganti data mockup), `apps/web/src/lib/api.js`
- **Kontrak:** [API_CONTRACT.md §3.3](API_CONTRACT.md#33-analytics--stock-forecast-dashboard-owner)
- **Langkah inti:**
  - Ganti data statis di `AdminAnalyticsPage.jsx` dengan data dari `/admin/analytics/summary` dan `/admin/analytics/sales-trend`.
  - Sediakan filter `start_date`, `end_date`, dan `product_id`, serta tampilkan kartu KPI, grafik tren Recharts, dan state kosong/loading yang rapi.
- **DoD & Cara cek:** Mengubah rentang tanggal atau produk langsung memperbarui kartu KPI dan grafik tanpa error render.

#### AI-09
- **Task:** RAG: embedding katalog/FAQ + FAISS + integrasi `/chat`
- **PIC:** Raffi | **Depends:** `AI-06`, `AI-03` | **Branch:** `feat/AI-09-rag-faiss`
- **File terkait:** `services/ai/rag/retriever.py` (ganti baseline TF-IDF), `services/ai/rag/faqs_seed.json`, `services/ai/app/services/chat_service.py`, `services/ai/requirements.txt`
- **Kontrak:** [API_CONTRACT.md §4.3](API_CONTRACT.md#43-generatif-chatbot-rag--gemini--guardrail)
- **Langkah inti:**
  - Bangun indeks FAISS berbasis embedding untuk dokumen FAQ + katalog produk (menggantikan retriever TF-IDF sementara).
  - Integrasikan ke `KnowledgeRetriever.retrieve()` agar `/chat` memakai konteks relevan dan mengembalikan ID dokumen di field `sources`.
  - Pastikan startup di `main.py` memuat indeks dengan cepat dan `/health` melaporkan `rag_index: "loaded"`.
- **DoD & Cara cek:** Pertanyaan spesifik produk/harga/ongkir mengambil potongan konteks yang tepat (terlihat di `sources`) dan terjawab akurat oleh `/chat`.

#### AI-10
- **Task:** Deploy & hardening service FastAPI (classify + chat)
- **PIC:** Al-Fath | **Depends:** `AI-02`, `AI-06` | **Branch:** `feat/AI-10-ai-hardening`
- **File terkait:** `render.yaml`, `services/ai/app/main.py`, `services/ai/app/services/chat_service.py`, `services/ai/requirements.txt`
- **Langkah inti:**
  - Pastikan service FastAPI ter-deploy stabil di Render (cek startup time, batas RAM untuk model + FAISS, dan env var `GEMINI_API_KEY`).
  - Tambahkan timeout terukur untuk pemanggilan Gemini dan pastikan error kuota/jaringan ditangani dengan `503 AI_SERVICE_UNAVAILABLE` tanpa mematikan worker.
- **DoD & Cara cek:** URL FastAPI di Render merespons `GET /health` `"ok"`, dan `/classify-intent` + `/chat` berjalan normal saat dipanggil Express staging.

#### DS-06
- **Task:** Model forecast stok (MA vs regresi) + MAE/RMSE
- **PIC:** Fatih | **Depends:** `DS-03` | **Branch:** `feat/DS-06-stock-forecast`
- **File terkait:** notebook evaluasi di `services/ai/notebooks/`, modul/artefak forecast di `services/ai/`
- **Langkah inti:**
  - Latih dan bandingkan model Moving Average vs regresi (misal Linear Regression) menggunakan `services/ai/data/processed/daily_sales.csv`.
  - Hitung metrik **MAE** dan **RMSE** pada data uji, lalu pilih model dengan error terendah beserta aturan safety buffer stok.
- **DoD & Cara cek:** Tabel perbandingan MAE/RMSE terdokumentasi dan fungsi/artefak prediksi per produk siap dipakai oleh `DS-07`.

#### DS-07
- **Task:** Integrasi forecast → endpoint + chart
- **PIC:** Fatih / Kahar | **Depends:** `DS-06`, `BE-09` | **Branch:** `feat/DS-07-forecast-integration`
- **File terkait:** `services/ai/app/routers/forecast.py` (ganti data baseline), `apps/api/src/routes/adminAnalytics.routes.js` & controller, `apps/web/src/pages/AdminAnalyticsPage.jsx`
- **Kontrak:** [API_CONTRACT.md §3.3](API_CONTRACT.md#33-analytics--stock-forecast-dashboard-owner) & [§4.4](API_CONTRACT.md#44-prediksi-kebutuhan-stok)
- **Langkah inti:**
  - Ganti `_BASELINE_PRODUCTS` di `services/ai/app/routers/forecast.py` dengan model/perhitungan nyata dari `DS-06` (dukung `?days=1..30`).
  - Teruskan lewat Express `GET /api/v1/admin/analytics/stock-forecast` dan tampilkan tabel/grafik estimasi kebutuhan stok di `AdminAnalyticsPage.jsx`.
- **DoD & Cara cek:** Mengubah horizon hari (`days=7`, `days=14`) di dashboard Owner memperbarui angka `predicted_demand` dan `recommended_stock` dari FastAPI.

#### DS-08
- **Task:** Analisis tren final + rekomendasi
- **PIC:** Rezki | **Depends:** `DS-05` | **Branch:** `docs/DS-08-final-trends`
- **File terkait:** notebook/laporan final di `services/ai/notebooks/`, ringkasan untuk `README.md` (`OPS-13`)
- **Langkah inti:**
  - Finalisasi narasi temuan dari data penjualan, performa model forecast (`DS-06`), dan tren permintaan per varian.
  - Susun rekomendasi operasional yang konkret bagi Owner Sagumi (prioritas produksi, hari stok tambahan, bundling).
- **DoD & Cara cek:** Narasi analisis final dan daftar rekomendasi siap dimasukkan ke `README.md` dan materi demo.

#### OPS-11
- **Task:** Integrasi FE–BE–AI end-to-end (staging)
- **PIC:** Semua | **Depends:** All
- **File terkait:** konfigurasi env Vercel & Render (`render.yaml`, `docs/DEPLOY.md`)
- **Langkah inti:**
  - Pastikan seluruh env var di Vercel (Web), Render (Express API), Render (FastAPI AI), dan Supabase saling terhubung tanpa error CORS atau URL localhost tertinggal.
  - Jalankan smoke test cepat di URL staging untuk katalog, checkout, tracking, chatbot, dan dashboard Owner.
- **DoD & Cara cek:** Seluruh alur utama berjalan lancar di URL staging publik antar semua service.

### Sprint 4

#### QA-01
- **Task:** Uji E2E sesuai checklist
- **PIC:** Semua | **Depends:** `OPS-11`
- **Langkah inti:**
  - Uji seluruh skenario di staging: alur pelanggan (katalog → checkout → upload → tracking), chatbot (tanya produk, pemesanan, keluhan, out-of-context), dan Owner (login → kelola antrian FIFO → ubah status sampai `SELESAI` → cek analytics & forecast).
  - Catat setiap bug beserta langkah reproduksi dan bukti screenshot di GitHub Issues.
- **DoD & Cara cek:** Semua skenario checklist teruji (lulus atau memiliki issue pelacakan yang sudah ditutup sebelum rilis).

#### QA-02
- **Task:** Uji input invalid, upload salah, AI down
- **PIC:** Kahar / Annisa | **Depends:** `QA-01`
- **Langkah inti:**
  - Uji negative case: form checkout kosong/qty 0, upload file > 5 MB atau non-gambar, kode tracking salah, akses `/admin` tanpa login, dan transisi status ilegal.
  - Simulasikan service FastAPI/Gemini mati untuk memastikan Express mengembalikan `503 AI_SERVICE_UNAVAILABLE` dan web tetap stabil menampilkan pesan fallback.
- **DoD & Cara cek:** Tidak ada crash/layar putih pada semua skenario error, dan pesan error mudah dipahami pengguna.

#### QA-03
- **Task:** Uji responsif HP & desktop
- **PIC:** Annisa | **Depends:** `QA-01`
- **Langkah inti:**
  - Cek seluruh halaman (katalog, detail produk, checkout, tracking, chat widget, login & dashboard Owner) pada viewport mobile (~375px) dan desktop (≥1280px).
  - Perbaiki elemen terpotong, overflow horizontal, atau tombol yang sulit ditekan di layar HP.
- **DoD & Cara cek:** Semua halaman terbaca rapi tanpa scroll horizontal berlebih di HP maupun desktop.

#### QA-04
- **Task:** Uji relevansi chatbot + refusal
- **PIC:** Al-Fath | **Depends:** `AI-09`
- **Langkah inti:**
  - Uji minimal 15–20 pertanyaan pelanggan campuran (info produk, harga, cara pesan, keluhan, dan topik di luar Sagumi) setelah integrasi RAG FAISS (`AI-09`).
  - Periksa kecocokan jawaban dengan data katalog/FAQ (tidak halusinasi harga) serta konsistensi penolakan topik di luar domain.
- **DoD & Cara cek:** Laporan ringkas hasil uji (jumlah lolos, contoh jawaban, temuan perbaikan prompt/FAQ jika ada) terdokumentasi.

#### QA-05
- **Task:** Verifikasi angka analytics/forecast vs DB
- **PIC:** Rezki / Fatih | **Depends:** `FE-09`
- **Langkah inti:**
  - Bandingkan metrik di `AdminAnalyticsPage.jsx` (`total_orders`, `total_revenue`, `average_order_value`, `top_products`, grafik harian) dengan hasil query langsung di Supabase (pastikan status `DIBATALKAN` tidak ikut terhitung).
  - Cek konsistensi angka prediksi stok di dashboard dengan output langsung `/forecast/stock`.
- **DoD & Cara cek:** Seluruh angka di dashboard Owner cocok 100% dengan data di database dan output model.

#### BE-10
- **Task:** Hardening: rate limit chat, validasi tambahan, CORS produksi
- **PIC:** Kahar | **Depends:** `QA-02` | **Branch:** `feat/BE-10-prod-hardening`
- **File terkait:** `apps/api/src/app.js`, `apps/api/src/routes/chat.routes.js`, `apps/api/src/config/env.js`
- **Langkah inti:**
  - Pasang rate limiter pada endpoint publik (khususnya `POST /api/v1/chat` agar mengembalikan `429 RATE_LIMITED` saat spam).
  - Kunci `CORS_ORIGIN` hanya ke domain produksi Vercel, pasang header keamanan dasar (`helmet`), dan rapikan validasi input tambahan dari temuan `QA-02`.
- **DoD & Cara cek:** Spam request ke `/api/v1/chat` memicu `429 RATE_LIMITED` dan origin di luar domain frontend produksi diblokir CORS.

#### OPS-12
- **Task:** Deploy final + env produksi
- **PIC:** Kahar | **Depends:** `QA-01`
- **File terkait:** `render.yaml`, `docs/DEPLOY.md`
- **Langkah inti:**
  - Merge `dev` ke `main` setelah seluruh QA lulus, lalu verifikasi deployment produksi di Vercel dan Render.
  - Pastikan seluruh env produksi (`JWT_SECRET`, `GEMINI_API_KEY`, `SUPABASE_*`, `CORS_ORIGIN`, `VITE_API_BASE_URL`) terisi benar dan aman.
- **DoD & Cara cek:** Aplikasi di URL produksi (`main`) berjalan stabil dan siap dipakai untuk demo UMKM.

#### OPS-13
- **Task:** README lengkap (arsitektur, API, model, data, design rationale)
- **PIC:** Kahar (koord.), Al-Fath/Raffi (AI), Rezki/Fatih (DS) | **Depends:** All
- **File terkait:** `README.md` (dan tautan ke `docs/ARCHITECTURE.md`, `docs/API_CONTRACT.md`)
- **Langkah inti:**
  - Lengkapi `README.md` per bagian sesuai pemilik track: arsitektur & ringkasan API (Kahar), hasil eksperimen intent, RAG & guardrail (Raffi/Al-Fath), insight data & evaluasi forecast (Rezki/Fatih).
  - Sertakan cara jalan lokal singkat, URL demo, dan alasan pemilihan desain utama (*design rationale*).
- **DoD & Cara cek:** `README.md` lengkap, rapi, tanpa bagian kosong/placeholder, dan disetujui perwakilan tiap track.

#### OPS-14
- **Task:** User Guide Owner
- **PIC:** Annisa | **Depends:** `FE-08` | **Branch:** `docs/OPS-14-user-guide`
- **File terkait:** `docs/USER_GUIDE_OWNER.md` (file baru)
- **Langkah inti:**
  - Tulis panduan singkat berbahasa Indonesia sederhana untuk Owner Sagumi: cara login, memeriksa bukti transfer, mengubah status pesanan, dan membaca grafik analytics + estimasi stok.
  - Sertakan tangkapan layar tampilan terbaru agar mudah diikuti pengguna non-teknis.
- **DoD & Cara cek:** Dokumen panduan selesai, mudah dipahami orang awam, dan dapat dipakai saat sesi demo (`OPS-15`).

#### OPS-15
- **Task:** Skenario demo + sesi demo UMKM + catat feedback
- **PIC:** Kahar (leader) | **Depends:** `OPS-12`
- **Langkah inti:**
  - Susun urutan skenario demo 5–10 menit (aliran pembeli → chatbot → proses pesanan Owner → dashboard analytics).
  - Lakukan sesi demo langsung bersama Owner/perwakilan UMKM Sagumi dan catat tanggapan, kendala, serta masukan perbaikan.
- **DoD & Cara cek:** Sesi demo terlaksana dan catatan feedback UMKM terdokumentasi untuk laporan/presentasi akhir.

#### OPS-16
- **Task:** Isi logbook Checkpoint 3
- **PIC:** Semua
- **Langkah inti:**
  - Pastikan seluruh anggota mengisi progres, kontribusi PR/task, dan refleksi di logbook Checkpoint 3 sebelum tenggat program.
- **DoD & Cara cek:** Status logbook seluruh anggota tim lengkap 100%.

### Optional / Side Quest

#### AI-11
- **Task:** Model sentimen keluhan (≥2 kelas)
- **PIC:** Raffi | **Depends:** `AI-05`
- **File terkait:** `services/ai/training/`, `services/ai/models/`
- **Langkah inti:**
  - Latih model klasifikasi sentimen/urgensi pesan pelanggan (minimal 2 kelas) hanya jika seluruh task inti Sprint 3 sudah selesai lebih awal.
- **DoD & Cara cek:** Notebook/skrip evaluasi + metrik performa tersedia tanpa mengganggu stabilitas branch utama.

#### AI-12
- **Task:** Eksperimen SLM/LLM open-source lokal untuk generation
- **PIC:** Al-Fath | **Depends:** `AI-09`
- **File terkait:** `services/ai/notebooks/` atau eksperimen terpisah
- **Langkah inti:**
  - Uji coba model open-source lokal (misal via Ollama/Transformers) sebagai pembanding Gemini dalam kualitas jawaban dan latensi hanya jika Sprint 3 selesai lebih awal.
- **DoD & Cara cek:** Catatan hasil perbandingan kualitas jawaban dan latensi tersedia untuk dokumentasi tim.

#### FE-11
- **Task:** Simpan riwayat ID pesanan terakhir (`localStorage`) sebagai tombol preset di `/track`
- **PIC:** Annisa | **Depends:** `FE-06` | **Branch:** `feat/FE-11-recent-order-presets`
- **File terkait:** `apps/web/src/pages/CheckoutPage.jsx`, `apps/web/src/pages/TrackingPage.jsx`
- **Langkah inti:**
  - Simpan 3–5 `reference_code` pesanan terbaru ke `localStorage` (misal key `sagumi_recent_orders`) setiap checkout sukses di `CheckoutPage.jsx`.
  - Tampilkan tombol preset/chip kode pesanan terbaru di `TrackingPage.jsx` agar pelanggan bisa langsung klik untuk melacak tanpa mengetik ulang.
- **DoD & Cara cek:** Setelah checkout berhasil lalu membuka `/track`, tombol ID pesanan terbaru muncul dan langsung memuat status pesanan saat diklik.

#### BE-11
- **Task:** CRUD produk & stok admin (`/api/v1/admin/products`), upload foto 800×800 WebP, & sinkronisasi stok checkout/batal
- **PIC:** Kahar | **Depends:** `BE-05`, `BE-07` | **Branch:** `feat/owner-products-stock`
- **File terkait:** `apps/api/db/schema.sql`, `apps/api/db/migrations/001_add_product_stock.sql`, `apps/api/src/controllers/adminProducts.controller.js`, `apps/api/src/routes/adminProducts.routes.js`, `apps/api/src/validators/adminProducts.validator.js`, `apps/api/src/utils/productImageStorage.js`, `apps/api/src/utils/stock.js`, `apps/api/src/controllers/orders.controller.js`, `apps/api/src/controllers/adminOrders.controller.js`, `apps/api/tests/adminProducts.test.js`
- **DoD & Cara cek:** Kolom `stock` termigrasi, endpoint CRUD & upload foto `800×800` WebP (bucket `product-images`) aktif di bawah JWT Owner, checkout mengurangi stok secara atomik, pembatalan `DIBATALKAN` mengembalikan stok, dan seluruh test `npm test --workspace @sagumi/api` lulus.

#### FE-12
- **Task:** Halaman Owner `Produk & Stok` (`/admin/products`) + uploader foto + sinkronisasi stok katalog/checkout
- **PIC:** Kahar / Annisa | **Depends:** `BE-11`, `FE-08` | **Branch:** `feat/owner-products-stock`
- **File terkait:** `apps/web/src/pages/AdminProductsPage.jsx`, `apps/web/src/components/AdminLayout.jsx`, `apps/web/src/App.jsx`, `apps/web/src/lib/api.js`, `apps/web/src/lib/CartContext.jsx`, `apps/web/src/pages/CatalogPage.jsx`, `apps/web/src/pages/ProductDetailPage.jsx`, `apps/web/src/pages/CheckoutPage.jsx`
- **DoD & Cara cek:** Owner dapat mengelola stok, ketersediaan, serta upload foto produk 1:1 di `/admin/products` tanpa overflow di Desktop/Mobile; katalog, detail produk, keranjang, dan checkout menampilkan stok langsung serta badge `Habis`.
