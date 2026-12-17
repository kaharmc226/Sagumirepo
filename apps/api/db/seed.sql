-- ============================================================================
-- Sagumi (A26-CS277) — Initial Seed Data (Katalog Produk UMKM & FAQ Awal)
-- CATATAN: Daftar produk di bawah disinkronkan dengan nama & harga produk
-- awal UMKM Sagumi di Supabase (deskripsi & foto dapat dilengkapi via
-- menu Owner /admin/products).
-- ============================================================================

INSERT INTO products (name, slug, description, price, image_url, stock, is_available)
VALUES
  ('Biskuit Sagu Cokelat', 'biskuit-sagu-cokelat', NULL, 17000, NULL, 20, TRUE),
  ('Crispy Brownies Sagu', 'crispy-brownies-sagu', NULL, 17000, NULL, 20, TRUE),
  ('Chips Sagu Daun Kelor', 'chips-sagu-daun-kelor', NULL, 17000, NULL, 20, TRUE),
  ('Biskuit Sagu Mete', 'biskuit-sagu-mete', NULL, 17000, NULL, 20, TRUE),
  ('Teng-Teng Cokelat Mete', 'teng-teng-cokelat-mete', NULL, 20000, NULL, 20, TRUE)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO faqs (question, answer, category)
VALUES
  ('Jam operasional Sagumi buka jam berapa?', 'Sagumi melayani pemesanan online setiap hari pukul 08.00–20.00 WITA.', 'operasional'),
  ('Bagaimana cara memesan produk Sagumi?', 'Pilih produk di katalog, isi formulir pemesanan, unggah bukti transfer, lalu simpan ID Referensi untuk melacak status pesanan.', 'pemesanan'),
  ('Bagaimana cara melacak status pesanan?', 'Masukkan ID Referensi (contoh: SGM-20261123-A1B2) pada halaman Lacak Pesanan.', 'pemesanan'),
  ('Apakah produk Sagumi aman dikirim ke luar kota?', 'Ya, produk dikemas rapat sehingga aman untuk pengiriman dalam maupun luar kota Kendari.', 'pengiriman'),
  ('Berapa lama pesanan diproses setelah pembayaran?', 'Pesanan diverifikasi dan diproses sesuai urutan antrian (FIFO) pada hari yang sama atau maksimal H+1 kerja.', 'pemesanan')
ON CONFLICT (question) DO NOTHING;
