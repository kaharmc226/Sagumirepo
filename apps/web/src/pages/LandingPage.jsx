import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { Button, Card, Input } from '../components/ui';

const CATEGORIES = ['Keripik Sagu', 'Bagea', 'Brownies'];

export default function LandingPage() {
  const [code, setCode] = useState('');
  const navigate = useNavigate();

  function handleTrack(e) {
    e.preventDefault();
    const normalized = code.trim().toUpperCase();
    if (normalized) navigate(`/track?code=${encodeURIComponent(normalized)}`);
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-gradient-to-r from-sagumi-800 via-sagumi-700 to-sagumi-500 p-6 text-white shadow-sm sm:p-8">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Oleh-Oleh Khas Kendari</span>
        </div>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">Cemilan Sagu Asli Sagumi</h1>
        <p className="mt-1.5 max-w-xl text-sm text-sagumi-50">
          Renyah, higienis, dan diproses sesuai urutan antrian (FIFO). Pesan online, unggah bukti
          transfer, dan lacak status pesanan kapan saja.
        </p>
        <Link
          to="/katalog"
          className="mt-5 inline-block rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-sagumi-800 hover:bg-sagumi-50"
        >
          Pesan Sekarang
        </Link>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-3 p-5 lg:col-span-2">
          <h2 className="text-lg font-semibold text-stone-900">Kategori Populer</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {CATEGORIES.map((name) => (
              <Link
                key={name}
                to="/katalog"
                className="rounded-xl bg-gradient-to-br from-sagumi-100 to-sagumi-200/70 py-8 text-center text-sm font-semibold text-sagumi-800"
              >
                {name}
              </Link>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <form onSubmit={handleTrack} className="space-y-3">
            <h2 className="text-lg font-semibold text-stone-900">Lacak Pesanan</h2>
            <Input
              id="landing-code"
              aria-label="Kode referensi"
              placeholder="SGM-YYYYMMDD-XXXX"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <Button type="submit" className="w-full">Cek Status</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}