import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  History,
  Loader2,
  MessageCircle,
  PackageSearch,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { formatDateTime, formatRupiah, parseApiError, trackOrder } from '../lib/api';
import { buildOwnerOrderInquiryWhatsAppUrl } from '../lib/whatsapp';
import { Button, Card, Input, Loader, StatusBadge } from '../components/ui';
import {
  clearRecentOrders,
  getRecentOrders,
  removeRecentOrder,
  saveRecentOrder,
} from '../lib/recentOrders';

const ORDER_STEPS = ['MENUNGGU_KONFIRMASI', 'DIPROSES', 'SIAP_DIKIRIM', 'SELESAI'];

export default function TrackingPage() {
  const { referenceCode: routeCode } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const urlCode = (routeCode || searchParams.get('code') || '').trim().toUpperCase();

  const [code, setCode] = useState(urlCode);
  const [inputError, setInputError] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [lastSearchedCode, setLastSearchedCode] = useState('');
  const requestSeqRef = useRef(0);
  const [recentOrders, setRecentOrders] = useState(() => getRecentOrders());

  const fetchOrder = useCallback(async (targetCode) => {
    const normalized = String(targetCode || '').trim().toUpperCase();
    if (!normalized) return;

    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    setLastSearchedCode(normalized);

    try {
      const data = await trackOrder(normalized);
      if (seq !== requestSeqRef.current) return;
      setResult(data);
      if (data?.reference_code) {
        setRecentOrders(saveRecentOrder(data.reference_code));
      }
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setResult(null);
      setError(parseApiError(err));
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    setCode(urlCode);
    setInputError('');
    if (urlCode) {
      fetchOrder(urlCode);
    } else {
      requestSeqRef.current += 1;
      setResult(null);
      setError(null);
      setLoading(false);
      setLastSearchedCode('');
    }
  }, [urlCode, fetchOrder]);

  function handleSearch(e) {
    e.preventDefault();
    const normalized = code.trim().toUpperCase();
    if (!normalized) {
      setInputError('Masukkan kode referensi pesanan terlebih dahulu.');
      return;
    }

    setInputError('');
    setCode(normalized);

    if (normalized === urlCode) {
      fetchOrder(normalized);
    } else if (routeCode) {
      navigate(`/track?code=${encodeURIComponent(normalized)}`);
    } else {
      setSearchParams({ code: normalized });
    }
  }

  function handleSelectRecentOrder(targetCode) {
    setInputError('');
    setCode(targetCode);
    if (targetCode === urlCode) {
      fetchOrder(targetCode);
    } else if (routeCode) {
      navigate(`/track?code=${encodeURIComponent(targetCode)}`);
    } else {
      setSearchParams({ code: targetCode });
    }
  }

  function handleRemoveRecentOrder(targetCode) {
    setRecentOrders(removeRecentOrder(targetCode));
  }

  function handleClearRecentOrders() {
    setRecentOrders(clearRecentOrders());
  }

  const activeStepIndex = ORDER_STEPS.indexOf(result?.status);
  const latestNote = result?.history?.length
    ? result.history[result.history.length - 1]?.note
    : '';
  const ownerWhatsAppUrl = result ? buildOwnerOrderInquiryWhatsAppUrl(result) : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Lacak Pesanan</h1>
        <p className="text-xs text-stone-500">
          Menampilkan status &amp; ringkasan item aman (tanpa data HP/alamat pribadi).
        </p>
      </div>

      <Card className="space-y-2 p-5">
        <form onSubmit={handleSearch} className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <div className="flex-1">
            <Input
              id="reference-code"
              name="reference_code"
              placeholder="Contoh: SGM-20261218-A1B2C3D4"
              value={code}
              error={inputError}
              onChange={(e) => {
                setCode(e.target.value);
                if (inputError) setInputError('');
              }}
            />
          </div>
          <Button type="submit" disabled={loading} className="w-full sm:w-auto">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            <span>Cari</span>
          </Button>
        </form>
        <p className="text-xs text-stone-600">Format kode referensi: SGM-YYYYMMDD-XXXXXXXX</p>
        {recentOrders.length > 0 && (
          <div className="border-t border-stone-100 pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600">
                <History className="h-3.5 w-3.5 text-stone-400" />
                <span>Pesanan terakhir di perangkat ini</span>
              </span>
              <button
                type="button"
                onClick={handleClearRecentOrders}
                className="text-xs font-medium text-stone-500 hover:text-stone-800 hover:underline"
              >
                Hapus semua
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {recentOrders.map((item) => {
                const isActive = item === urlCode;
                return (
                  <div
                    key={item}
                    className={`inline-flex max-w-full items-center overflow-hidden rounded-lg border text-xs transition-colors ${
                      isActive
                        ? 'border-sagumi-400 bg-sagumi-50 text-sagumi-800'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-sagumi-300'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleSelectRecentOrder(item)}
                      className="min-h-[36px] truncate px-2.5 py-1.5 font-mono font-medium disabled:opacity-50"
                    >
                      {item}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveRecentOrder(item)}
                      aria-label={`Hapus ${item} dari riwayat`}
                      title="Hapus dari riwayat"
                      className="inline-flex min-h-[36px] min-w-[32px] items-center justify-center border-l border-inherit px-1.5 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      {loading && (
        <Card className="p-5">
          <Loader text="Memuat status pesanan..." />
        </Card>
      )}

      {!loading && error?.code === 'NOT_FOUND' && (
        <Card className="space-y-2 p-8 text-center">
          <PackageSearch className="mx-auto h-10 w-10 text-stone-400" />
          <h2 className="text-base font-semibold text-stone-900">Pesanan tidak ditemukan</h2>
          <p className="text-sm text-stone-600">
            Kode referensi <span className="font-mono font-semibold">{lastSearchedCode}</span> tidak
            terdaftar. Pastikan penulisan kode sesuai dengan bukti pesanan Anda.
          </p>
        </Card>
      )}

      {!loading && error && error.code !== 'NOT_FOUND' && (
        <Card className="space-y-3 border-red-200 bg-red-50/60 p-6 text-center">
          <AlertCircle className="mx-auto h-9 w-9 text-red-600" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-red-900">Gagal memuat pesanan</h2>
            <p className="text-sm text-red-700">{error.message}</p>
          </div>
          {lastSearchedCode && (
            <div className="pt-1">
              <Button variant="outline" size="sm" onClick={() => fetchOrder(lastSearchedCode)}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Coba Lagi</span>
              </Button>
            </div>
          )}
        </Card>
      )}

      {!loading && !error && !result && (
        <Card className="space-y-2 p-8 text-center">
          <PackageSearch className="mx-auto h-10 w-10 text-sagumi-500" />
          <h2 className="text-base font-semibold text-stone-900">Cek Status Pesanan Anda</h2>
          <p className="text-sm text-stone-600">
            Masukkan kode referensi yang Anda terima setelah checkout untuk melihat progres
            pemrosesan pesanan.
          </p>
        </Card>
      )}

      {!loading && result && (
        <Card className="space-y-6 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-4">
            <div>
              <p className="text-xs text-stone-600">Kode Referensi</p>
              <p className="break-all font-mono text-base font-bold sm:text-lg">
                {result.reference_code}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={result.status} />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={() => fetchOrder(result.reference_code)}
                title="Perbarui status"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Perbarui</span>
              </Button>
            </div>
          </div>

          {result.status === 'DIBATALKAN' ? (
            <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <p className="font-semibold">Pesanan Dibatalkan</p>
                <p className="mt-0.5 text-xs text-red-700">
                  {latestNote || 'Pesanan ini dibatalkan. Hubungi Owner Sagumi bila ada pertanyaan.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ORDER_STEPS.map((step, idx) => {
                const reached = activeStepIndex >= idx;
                return (
                  <div
                    key={step}
                    className={`flex min-h-[48px] items-center justify-center rounded-lg border px-2.5 py-2 text-center text-xs font-medium ${
                      reached
                        ? 'border-sagumi-300 bg-sagumi-50 text-sagumi-800'
                        : 'border-stone-200 bg-stone-50 text-stone-400'
                    }`}
                  >
                    {idx + 1}. {step.replaceAll('_', ' ')}
                  </div>
                );
              })}
            </div>
          )}

          <div>
            <h2 className="text-sm font-semibold text-stone-700">Item Pesanan</h2>
            <ul className="mt-2 space-y-1.5 text-sm">
              {(result.items || []).map((item, idx) => (
                <li key={idx} className="flex justify-between">
                  <span>
                    {item.qty}x {item.product_name}
                  </span>
                  <span className="font-medium">{formatRupiah(item.line_total)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex justify-between border-t border-stone-100 pt-2 font-bold">
              <span>Total</span>
              <span className="text-sagumi-700">{formatRupiah(result.total)}</span>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-stone-700">Riwayat Status</h2>
            {result.history?.length ? (
              <ol className="mt-2 space-y-3 border-l-2 border-sagumi-200 pl-4 text-sm">
                {result.history.map((h, idx) => (
                  <li key={idx}>
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <p className="font-medium text-stone-900">{h.status.replaceAll('_', ' ')}</p>
                      <span className="text-xs text-stone-400">{formatDateTime(h.created_at)}</span>
                    </div>
                    {h.note && <p className="text-xs text-stone-500">{h.note}</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-xs text-stone-500">Belum ada riwayat status.</p>
            )}
          </div>

          {ownerWhatsAppUrl && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
              <p className="text-xs text-stone-500">
                Ada kendala atau pertanyaan tentang pesanan ini?
              </p>
              <a
                href={ownerWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-100 sm:w-auto"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Hubungi Owner via WhatsApp</span>
              </a>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
