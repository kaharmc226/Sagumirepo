# Audit & Perbaikan UI/UX Mobile — Sagumi (`FE-16`)

- **Tanggal Audit:** 18 Desember 2026
- **Target Produksi:** `https://sagumi.vercel.app`
- **Sumber Verifikasi:** Screenshot mobile asli di iPhone (halaman publik & dashboard admin) + inspeksi DOM, kelas Tailwind/CSS, dan ukuran piksel aktual elemen interaktif via browser.

Secara umum tampilan mobile Sagumi sudah bebas *overflow* horizontal, grafik penjualan harian terbaca rapi tanpa tabrakan label, foto produk asli tampil tajam, dan tabel pesanan otomatis beralih menjadi kartu di layar sempit. Berikut daftar audit P0–P2 beserta perbaikan yang diimplementasikan pada branch `fix/FE-16-mobile-ui-ux-polish` (`FE-16`).

---

## Ringkasan Prioritas

| Prioritas | Fokus Perbaikan | Area Terdampak |
| --- | --- | --- |
| **P0 (Tinggi)** | Bug visual tumpang tindih & pemanfaatan layar atas | Footer + `Tanya Sagumi`, portal modal admin, navigasi atas admin, badge kartu pesanan |
| **P1 (Sedang)** | Target sentuh `40–44 px`, pencegahan *auto-zoom* iOS, dan kerapian tombol/grid | Seluruh form/input, Detail Produk, Lacak Pesanan, Checkout, Perkiraan Stok |
| **P2 (Rendah)** | Poles visual, aksesibilitas, dan konsistensi minor | Navbar publik, filter *horizontal scroll*, kode footer, toast keranjang, tooltip grafik |

---

## P0 — Prioritas Utama (Bug Visual & Area Kritis)

- [x] **Tombol mengambang `Tanya Sagumi` menutupi footer di semua halaman publik**
  - **Perbaikan:** Menambahkan ruang bawah aman pada footer halaman publik (`pb-24 sm:pb-6`) di [`Layout.jsx`](../apps/web/src/components/Layout.jsx) agar konten terbawah selalu berada di atas tombol mengambang `Tanya Sagumi`.

- [x] **Header sticky admin menimpa *backdrop* modal**
  - **Akar masalah:** Modal pada [`AdminProductsPage.jsx`](../apps/web/src/pages/AdminProductsPage.jsx), [`AdminDashboardPage.jsx`](../apps/web/src/pages/AdminDashboardPage.jsx), dan [`OwnerGuideModal.jsx`](../apps/web/src/components/OwnerGuideModal.jsx) dirender di dalam wrapper `<div className="space-y-6">` milik [`AdminLayout.jsx`](../apps/web/src/components/AdminLayout.jsx). Kelas `space-y-6` (`margin-top: 1.5rem` pada elemen anak setelah anak pertama) membuat overlay `fixed inset-0` tergeser turun ~24 px di bawah header sticky atau terikat *stacking context* lokal.
  - **Perbaikan:** Merender seluruh modal admin via React `createPortal(..., document.body)` dengan `z-50` agar overlay gelap penuh menutupi viewport dari tepi paling atas di atas header (`z-30`).

- [x] **Navigasi atas Admin membungkus jadi 3 baris penuh**
  - **Perbaikan:** Pada [`AdminLayout.jsx`](../apps/web/src/components/AdminLayout.jsx), tab utama (`Antrian Pesanan`, `Produk & Stok`, `Laporan Penjualan`) diubah menjadi 1 baris *horizontal scroll* (`flex-nowrap overflow-x-auto`) dengan gradasi petunjuk di tepi kanan mobile, serta badge email `owner@sagumi.id` disembunyikan di `< sm` (`hidden sm:inline-flex`) dengan `no-underline`.

- [x] **Kode pesanan panjang & badge status patah jadi 2 baris di Antrian Pesanan**
  - **Perbaikan:** Menambahkan `shrink-0 whitespace-nowrap` pada `StatusBadge` di [`ui.jsx`](../apps/web/src/components/ui.jsx) serta menata header kartu antrian mobile di [`AdminDashboardPage.jsx`](../apps/web/src/pages/AdminDashboardPage.jsx) agar kode referensi dan badge status tersusun rapi di layar `360–390 px` tanpa mematahkan teks badge.

---

## P1 — Kenyamanan Sentuh, Form, & Perataan Layout

### Global (Publik & Admin)
- [x] **Cegah *auto-zoom* di iOS Safari**
  - **Perbaikan:** Menggunakan `text-base sm:text-sm` (`16 px` di mobile) pada `Input`, `Textarea` ([`ui.jsx`](../apps/web/src/components/ui.jsx)), input pencarian [`CatalogPage.jsx`](../apps/web/src/pages/CatalogPage.jsx) & [`AdminProductsPage.jsx`](../apps/web/src/pages/AdminProductsPage.jsx), input chat [`ChatWidget.jsx`](../apps/web/src/components/ChatWidget.jsx), input jumlah [`ProductDetailPage.jsx`](../apps/web/src/pages/ProductDetailPage.jsx), serta `<select>` dan `<input type="date">` di [`AdminAnalyticsPage.jsx`](../apps/web/src/pages/AdminAnalyticsPage.jsx).

- [x] **Perbesar target sentuh (*touch target*) ke minimal `40–44 px`**
  - **Perbaikan:** Menaikkan ukuran tombol `Button` (`sm` `min-h-[40px]` di mobile, `md` `min-h-[44px]`, `lg` `min-h-[48px]`), tinggi `Input` (`min-h-[44px]`), tautan navbar publik (`min-h-[44px]`), tombol refresh/tutup/kirim & quick-reply di [`ChatWidget.jsx`](../apps/web/src/components/ChatWidget.jsx) (`h-10 w-10` / `h-11 w-11`), stepper `-`/`+` di [`CheckoutPage.jsx`](../apps/web/src/pages/CheckoutPage.jsx) & [`ProductDetailPage.jsx`](../apps/web/src/pages/ProductDetailPage.jsx) (`h-10 w-10`), tombol tutup `X` di semua modal admin (`h-10 w-10`), serta tab/filter/toggle di [`AdminAnalyticsPage.jsx`](../apps/web/src/pages/AdminAnalyticsPage.jsx) dan [`AdminDashboardPage.jsx`](../apps/web/src/pages/AdminDashboardPage.jsx).

- [x] **Naikkan ukuran teks kecil (`11 px`) menjadi minimal `12 px` (`text-xs`) & perbaiki kontras**
  - **Perbaikan:** Mengganti `text-[11px]` / `text-[10px]` dan `fontSize: 11` grafik menjadi `text-xs` (`12 px`) serta meningkatkan kontras teks informasional (`text-stone-600`) di badge `Owner`, timestamp antrian, subjudul KPI, label grafik, kartu Perkiraan Stok, kotak status `/track`, dan widget chat.

### Per Halaman
- [x] **Detail Produk ([`ProductDetailPage.jsx`](../apps/web/src/pages/ProductDetailPage.jsx))**
  - Menata tombol **`Tambah ke Keranjang`** dan **`Pesan Sekarang`** menjadi `flex-col gap-2.5 sm:flex-row` agar teks tombol tidak terpecah 2 baris di mobile, serta menambahkan stepper `-` / `+` (`h-10 w-10`) di samping input jumlah.
  - *(Catatan: penambahan data komposisi/berat produk bergantung pada pengisian deskripsi produk oleh Owner melalui `/admin/products`.)*

- [x] **Lacak Pesanan ([`TrackingPage.jsx`](../apps/web/src/pages/TrackingPage.jsx))**
  - Menyeragamkan tinggi 4 kotak tahap status (`flex min-h-[48px] items-center justify-center`), menumpuk input & tombol `Cari` secara vertikal di `< sm`, serta mempersingkat placeholder (`Contoh: SGM-20261218-A1B2C3D4`).

- [x] **Checkout ([`CheckoutPage.jsx`](../apps/web/src/pages/CheckoutPage.jsx))**
  - Mengubah field nomor HP ke `type="tel"` + `inputMode="tel"`, memisahkan label `Bukti Transfer` dan subteks `Format JPG, PNG, atau WebP · maks. 4 MB` agar tidak ada kata yatim di sebelah tombol `Hapus`, menambahkan `truncate` pada nama file panjang, dan membuat tombol halaman sukses penuh lebar di mobile.

- [x] **Laporan Penjualan — Perkiraan Stok ([`AdminAnalyticsPage.jsx`](../apps/web/src/pages/AdminAnalyticsPage.jsx))**
  - Menjadikan pil rentang perkiraan `grid-cols-3` 1 baris dengan label ringkas (`7 Hari`, `14 Hari`, `30 Hari`), serta meluruskan badge `Siapkan ... bks` dan `Pola biasa: ...` rata kiri di mobile (`text-left sm:text-right`).

---

## P2 — Poles Visual & Aksesibilitas

- [x] **Navbar Publik ([`Layout.jsx`](../apps/web/src/components/Layout.jsx)):** Menambahkan `aria-label="Keranjang"` dan `aria-label="Dashboard Owner"` pada tautan ikon-saja di mobile.
- [x] **Katalog ([`CatalogPage.jsx`](../apps/web/src/pages/CatalogPage.jsx)):** Mengganti rasio foto mobile ke `aspect-[4/3] sm:aspect-square`, mengganti jargon API menjadi `"Stok & harga terbaru"`, serta memosisikan [`Toast`](../apps/web/src/components/ui.jsx) di `bottom-24` agar aman di atas tombol `Tanya Sagumi`.
- [x] **Filter *horizontal scroll* ([`AdminDashboardPage.jsx`](../apps/web/src/pages/AdminDashboardPage.jsx), [`AdminProductsPage.jsx`](../apps/web/src/pages/AdminProductsPage.jsx)):** Mempersingkat chip menjadi `Habis / Off` dan menambahkan gradasi pudar pada tepi kanan area scroll di mobile.
- [x] **Footer Global ([`Layout.jsx`](../apps/web/src/components/Layout.jsx)):** Membungkus kode proyek dengan `<span className="whitespace-nowrap">A26-CS277</span>`.
- [x] **Tooltip Grafik & Footer Modal ([`AdminAnalyticsPage.jsx`](../apps/web/src/pages/AdminAnalyticsPage.jsx), [`AdminDashboardPage.jsx`](../apps/web/src/pages/AdminDashboardPage.jsx)):** Memadatkan lebar `SalesTooltip` di mobile (`max-w-[210px]`) dan menata 3 tombol footer modal Detail Pesanan agar bertumpuk rapi di layar sempit (`flex-col-reverse sm:flex-row`).
