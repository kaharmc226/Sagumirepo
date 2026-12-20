import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  BellRing,
  BookOpen,
  ChevronDown,
  ClipboardList,
  HelpCircle,
  MessageCircle,
  Package,
  X,
} from 'lucide-react';
import { Button } from './ui';

const GUIDE_SECTIONS = [
  {
    id: 'orders',
    icon: ClipboardList,
    title: '1. Memproses Pesanan Masuk',
    items: [
      'Buka menu Antrian Pesanan, lalu pastikan tab paling kiri (Menunggu Konfirmasi) terpilih. Pesanan paling atas adalah yang paling awal masuk.',
      'Ketuk Detail & Bukti untuk memeriksa daftar barang, total harga, dan foto bukti transfer pembeli.',
      'Jika pembayaran sudah cocok, tekan → Diproses, lanjut ke → Siap Dikirim saat selesai dikemas, dan → Selesai setelah diterima pembeli.',
    ],
    badges: [
      { label: 'Menunggu Konfirmasi', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
      { label: 'Diproses', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
      { label: 'Siap Dikirim', cls: 'bg-purple-100 text-purple-800 border-purple-200' },
      { label: 'Selesai', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
      { label: 'Dibatalkan', cls: 'bg-red-100 text-red-800 border-red-200' },
    ],
  },
  {
    id: 'notifications',
    icon: BellRing,
    title: '2. Notifikasi HP & Pintasan Layar Utama',
    items: [
      'Tekan Aktifkan Notifikasi Pesanan di bagian atas halaman, lalu pilih Izinkan pada popup browser agar HP berbunyi saat ada pesanan baru.',
      'Tekan Tes untuk mencoba apakah banner notifikasi sudah muncul di HP/laptop Anda.',
      'Agar praktis seperti aplikasi di HP Android: buka menu titik tiga (⋮) Chrome → pilih Tambahkan ke layar utama.',
      'Jika meminjam perangkat orang lain, tekan Matikan pada notifikasi lalu tekan Keluar (menu ☰ di pojok kanan atas) setelah selesai.',
    ],
  },
  {
    id: 'quick-actions',
    icon: MessageCircle,
    title: '3. Hubungi Pembeli, Info Paket & Batal Aman',
    items: [
      'Di dalam Detail & Bukti, tekan Hubungi via WhatsApp untuk langsung membuka chat WA pembeli dengan kode pesanan terisi otomatis.',
      'Tekan Salin Info Paket untuk menyalin nama, nomor HP, alamat, dan daftar item ke kurir.',
      'Untuk membatalkan pesanan yang tidak valid, buka Detail & Bukti → isi alasan (opsional) → tekan Batalkan Pesanan → konfirmasi Ya, Batalkan Pesanan. Stok produk akan otomatis kembali.',
    ],
  },
  {
    id: 'products',
    icon: Package,
    title: '4. Mengatur Produk, Foto & Stok Dapur',
    items: [
      'Buka menu Produk & Stok untuk menambah produk baru, mengubah harga, mengganti foto, atau memperbarui stok harian.',
      'Centang "Dibuat sesuai pesanan (tanpa batas stok)" bila ingin menerima pesanan jumlah besar tanpa harus memperbarui angka stok terus-menerus.',
      'Jika memakai batas stok dan angka mencapai 0 (atau produk dinonaktifkan), katalog pembeli otomatis menampilkan tanda Habis.',
    ],
  },
  {
    id: 'analytics',
    icon: BarChart3,
    title: '5. Laporan Penjualan & Perkiraan Stok',
    items: [
      'Tab Ringkasan Penjualan menampilkan omzet bersih dan produk terlaris (pesanan Dibatalkan otomatis tidak dihitung).',
      'Tab Perkiraan Stok membantu memperkirakan kebutuhan produksi 7–30 hari ke depan untuk Hari Biasa, Pameran / Acara BI, Ramadan, Lebaran, dan Idul Adha.',
    ],
  },
  {
    id: 'troubleshooting',
    icon: HelpCircle,
    title: '6. Jika Mengalami Kendala',
    items: [
      'Loading agak lama (~30–50 detik) saat pertama kali dibuka adalah hal wajar pada server gratis yang baru bangun. Tunggu sebentar lalu tekan Perbarui.',
      'Jika notifikasi diblokir browser, ketuk ikon gembok di sebelah alamat website → Izin → ubah Notifikasi ke Izinkan, lalu muat ulang halaman.',
    ],
  },
];

export default function OwnerGuideModal({ open, onClose }) {
  const [openSectionId, setOpenSectionId] = useState('orders');

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="owner-guide-title"
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sagumi-100 text-sagumi-700">
              <BookOpen className="h-4 w-4" />
            </span>
            <div>
              <h2 id="owner-guide-title" className="text-base font-bold text-stone-900">
                Panduan Cepat Owner
              </h2>
              <p className="text-xs text-stone-500">
                Ringkasan langkah harian mengelola toko Sagumi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
          {GUIDE_SECTIONS.map((section) => {
            const Icon = section.icon;
            const isExpanded = openSectionId === section.id;

            return (
              <div
                key={section.id}
                className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50/50"
              >
                <button
                  type="button"
                  onClick={() => setOpenSectionId(isExpanded ? null : section.id)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 bg-white px-3.5 py-2.5 text-left text-sm font-semibold text-stone-900 hover:bg-stone-50"
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4 shrink-0 text-sagumi-600" />
                    <span>{section.title}</span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-stone-400 transition-transform ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isExpanded && (
                  <div className="space-y-2.5 border-t border-stone-200 px-3.5 py-3 text-xs leading-relaxed text-stone-700 sm:text-sm">
                    <ul className="list-disc space-y-1.5 pl-4">
                      {section.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>

                    {section.badges && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {section.badges.map((badge) => (
                          <span
                            key={badge.label}
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="sticky bottom-0 flex justify-end border-t border-stone-200 bg-white px-4 py-3 sm:px-5">
          <Button type="button" size="sm" onClick={onClose} className="min-h-[40px]">
            Mengerti, Tutup
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

