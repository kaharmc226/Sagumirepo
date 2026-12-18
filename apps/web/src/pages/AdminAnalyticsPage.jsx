import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Boxes,
  Calendar,
  Package,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchAdminAnalyticsSummary,
  fetchAdminSalesTrend,
  fetchAdminStockForecast,
  fetchProductsList,
  formatRupiah,
  parseApiError,
} from '../lib/api';
import { Button, Card, Loader } from '../components/ui';

function toUtcIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function shiftUtcDays(days) {
  const now = new Date();
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return toUtcIsoDate(new Date(todayUtcMs + days * 86_400_000));
}

function formatShortDateId(isoDate) {
  if (!isoDate) return '-';
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

function formatFullDateId(isoDate) {
  if (!isoDate) return '-';
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatDayMonthWeekdayId(isoDate) {
  if (!isoDate) return '-';
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

function formatYAxisTick(value, metric) {
  if (metric === 'total_orders') {
    return `${Math.round(value)}`;
  }
  if (value === 0) return 'Rp 0';
  if (value >= 1_000_000) {
    const jt = value / 1_000_000;
    return `Rp ${Number.isInteger(jt) ? jt : jt.toFixed(1)}jt`;
  }
  if (value >= 1_000) {
    return `Rp ${Math.round(value / 1_000)}rb`;
  }
  return `Rp ${value}`;
}

function SalesTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="max-w-[210px] rounded-xl border border-stone-200 bg-white px-2.5 py-2 text-xs shadow-lg sm:max-w-none sm:px-3.5 sm:py-2.5">
      <p className="font-semibold text-stone-900">{formatFullDateId(point.date)}</p>
      <div className="mt-1.5 space-y-1 text-stone-600">
        <p className="flex items-center justify-between gap-4">
          <span>Omzet</span>
          <span className="font-semibold text-sagumi-700">{formatRupiah(point.total_revenue)}</span>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span>Pesanan</span>
          <span className="font-semibold text-stone-900">{point.total_orders} pesanan</span>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span>Terjual</span>
          <span className="font-semibold text-stone-900">{point.total_qty} pcs</span>
        </p>
      </div>
    </div>
  );
}

const PERIOD_OPTIONS = [
  { id: '7d', label: '7 Hari Terakhir' },
  { id: '30d', label: '30 Hari Terakhir' },
  { id: 'custom', label: 'Pilih Tanggal' },
];

const FORECAST_HORIZON_OPTIONS = [
  { days: 7, label: '7 Hari' },
  { days: 14, label: '14 Hari' },
  { days: 30, label: '30 Hari' },
];

const FORECAST_EVENT_OPTIONS = [
  {
    id: 'normal',
    label: 'Hari Biasa',
    hint: 'Pola mingguan reguler (Senin–Jumat ramai, akhir pekan melandai)',
  },
  {
    id: 'pameran_bi',
    label: 'Pameran / Acara BI',
    hint: 'Jendela realistis 7 hari persiapan + 5 hari pameran KPwBI Sultra, lalu kembali normal',
  },
  {
    id: 'awal_ramadan',
    label: 'Mulai Ramadan',
    hint: '16 hari awal Ramadan reguler, lanjut lonjakan H-14 Lebaran dan masa libur Hari Raya',
  },
  {
    id: 'menjelang_lebaran',
    label: 'Menjelang Lebaran (H-14)',
    hint: 'Lonjakan persiapan 14 hari menuju Lebaran, diikuti penurunan saat libur Idul Fitri (H s.d. H+3)',
  },
  {
    id: 'menjelang_idul_adha',
    label: 'Menjelang Idul Adha (H-7)',
    hint: 'Kenaikan pesanan 7 hari sebelum Idul Adha, lalu melandai saat libur Hari Raya (H s.d. H+5)',
  },
];

export default function AdminAnalyticsPage() {
  const [activeTab, setActiveTab] = useState('sales'); // 'sales' | 'forecast'
  const [periodMode, setPeriodMode] = useState('30d');
  const [customStartDate, setCustomStartDate] = useState(() => shiftUtcDays(-6));
  const [customEndDate, setCustomEndDate] = useState(() => shiftUtcDays(0));
  const [selectedProduct, setSelectedProduct] = useState('all');
  const [chartMetric, setChartMetric] = useState('total_revenue'); // 'total_revenue' | 'total_orders'

  const [products, setProducts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [trendPoints, setTrendPoints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [forecastDays, setForecastDays] = useState(7);
  const [forecastEventMode, setForecastEventMode] = useState('normal');
  const [forecastData, setForecastData] = useState(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState('');

  const reqSeqRef = useRef(0);
  const forecastSeqRef = useRef(0);

  useEffect(() => {
    let active = true;
    fetchProductsList()
      .then((list) => {
        if (active) setProducts(list);
      })
      .catch(() => {
        // Keep dropdown usable with "Semua Produk" if catalog list fails silently
      });
    return () => {
      active = false;
    };
  }, []);

  const customDateError = useMemo(() => {
    if (periodMode !== 'custom') return '';
    if (!customStartDate || !customEndDate) {
      return 'Pilih tanggal mulai dan tanggal akhir terlebih dahulu.';
    }
    if (customStartDate > customEndDate) {
      return 'Tanggal mulai tidak boleh lebih besar dari tanggal akhir.';
    }
    return '';
  }, [periodMode, customStartDate, customEndDate]);

  const effectiveRange = useMemo(() => {
    const today = shiftUtcDays(0);
    if (periodMode === '7d') {
      return { startDate: shiftUtcDays(-6), endDate: today, label: '7 hari terakhir' };
    }
    if (periodMode === '30d') {
      return { startDate: shiftUtcDays(-29), endDate: today, label: '30 hari terakhir' };
    }
    return {
      startDate: customStartDate,
      endDate: customEndDate,
      label: `${formatShortDateId(customStartDate)} – ${formatShortDateId(customEndDate)}`,
    };
  }, [periodMode, customStartDate, customEndDate]);

  const loadAnalytics = useCallback(async () => {
    if (customDateError) return;

    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError('');

    const filters = {
      startDate: effectiveRange.startDate,
      endDate: effectiveRange.endDate,
      productId: selectedProduct,
    };

    try {
      const [summaryData, trendData] = await Promise.all([
        fetchAdminAnalyticsSummary(filters),
        fetchAdminSalesTrend(filters),
      ]);
      if (seq !== reqSeqRef.current) return;
      setSummary(summaryData);
      setTrendPoints(trendData?.points || []);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      if (err?.response?.status === 401) return;
      setError(parseApiError(err).message);
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, [effectiveRange.startDate, effectiveRange.endDate, selectedProduct, customDateError]);

  useEffect(() => {
    if (activeTab === 'sales') {
      loadAnalytics();
    }
  }, [activeTab, loadAnalytics]);

  const loadForecast = useCallback(async () => {
    const seq = ++forecastSeqRef.current;
    setForecastLoading(true);
    setForecastError('');

    try {
      const data = await fetchAdminStockForecast({
        days: forecastDays,
        eventMode: forecastEventMode,
      });
      if (seq !== forecastSeqRef.current) return;
      setForecastData(data);
    } catch (err) {
      if (seq !== forecastSeqRef.current) return;
      if (err?.response?.status === 401) return;
      setForecastError(parseApiError(err).message);
    } finally {
      if (seq === forecastSeqRef.current) {
        setForecastLoading(false);
      }
    }
  }, [forecastDays, forecastEventMode]);

  useEffect(() => {
    if (activeTab === 'forecast') {
      loadForecast();
    }
  }, [activeTab, loadForecast]);

  const forecastSummary = useMemo(() => {
    const items = forecastData?.items || [];
    if (!items.length) return null;

    const enriched = items.map((item) => {
      const predicted = item.predicted_demand || 0;
      const recommended = item.recommended_stock || 0;
      const baseline = item.baseline_predicted_demand ?? predicted;
      const routineQty = Math.min(predicted, baseline);
      const eventExtraQty = Math.max(0, predicted - baseline);
      const safetyBuffer = Math.max(0, recommended - predicted);
      return {
        ...item,
        routineQty,
        eventExtraQty,
        safetyBuffer,
      };
    });

    const sorted = [...enriched].sort((a, b) => b.recommended_stock - a.recommended_stock);
    const totalRecommended = enriched.reduce((sum, it) => sum + (it.recommended_stock || 0), 0);
    const totalPredicted = enriched.reduce((sum, it) => sum + (it.predicted_demand || 0), 0);
    const totalRoutine = enriched.reduce((sum, it) => sum + it.routineQty, 0);
    const totalEventExtra = enriched.reduce((sum, it) => sum + it.eventExtraQty, 0);
    const totalSafetyBuffer = enriched.reduce((sum, it) => sum + it.safetyBuffer, 0);
    const maxRecommended = sorted[0]?.recommended_stock || 1;
    return {
      sorted,
      topItem: sorted[0],
      totalRecommended,
      totalPredicted,
      totalRoutine,
      totalEventExtra,
      totalSafetyBuffer,
      maxRecommended,
    };
  }, [forecastData]);

  const activeEventMeta = useMemo(
    () => FORECAST_EVENT_OPTIONS.find((opt) => opt.id === forecastEventMode) || FORECAST_EVENT_OPTIONS[0],
    [forecastEventMode],
  );

  const hasChartData = useMemo(
    () => trendPoints.some((pt) => pt.total_revenue > 0 || pt.total_orders > 0),
    [trendPoints],
  );

  const highlight = useMemo(() => {
    if (!summary || summary.total_orders === 0) return null;

    let bestDay = null;
    for (const pt of trendPoints) {
      if (pt.total_revenue <= 0 && pt.total_orders <= 0) continue;
      if (
        !bestDay ||
        pt.total_revenue > bestDay.total_revenue ||
        (pt.total_revenue === bestDay.total_revenue && pt.total_orders > bestDay.total_orders)
      ) {
        bestDay = pt;
      }
    }

    const topProduct = summary.top_products?.[0] || null;
    return { bestDay, topProduct };
  }, [summary, trendPoints]);

  const topProducts = summary?.top_products || [];
  const maxTopRevenue = topProducts[0]?.total_revenue || 1;
  const pendingCount = summary?.pending_orders || 0;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-bold text-stone-900">Laporan Penjualan</h1>
          {activeTab === 'sales' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || Boolean(customDateError)}
              aria-label="Perbarui laporan penjualan"
              title="Perbarui laporan penjualan"
              className="h-9 min-h-[36px] w-9 shrink-0 px-0 sm:w-auto sm:px-3"
              onClick={loadAnalytics}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Perbarui</span>
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={forecastLoading}
              aria-label="Perbarui perkiraan stok"
              title="Perbarui perkiraan stok"
              className="h-9 min-h-[36px] w-9 shrink-0 px-0 sm:w-auto sm:px-3"
              onClick={loadForecast}
            >
              <RefreshCw className={`h-4 w-4 ${forecastLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Perbarui</span>
            </Button>
          )}
        </div>
        <p className="text-sm text-stone-600">
          Pantau perkembangan usaha Sagumi. Pesanan yang dibatalkan tidak dihitung dalam laporan ini.
        </p>
      </div>

      <div className="flex w-full rounded-xl border border-stone-200 bg-stone-100/80 p-1 sm:inline-flex sm:w-auto">
        <button
          type="button"
          onClick={() => setActiveTab('sales')}
          className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors sm:min-h-[38px] sm:flex-initial sm:py-1.5 ${
            activeTab === 'sales'
              ? 'bg-white text-stone-900 shadow-sm'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <BarChart3 className="h-4 w-4 text-sagumi-600" />
          <span>Ringkasan Penjualan</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('forecast')}
          className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors sm:min-h-[38px] sm:flex-initial sm:py-1.5 ${
            activeTab === 'forecast'
              ? 'bg-white text-stone-900 shadow-sm'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Boxes className="h-4 w-4 text-sagumi-600" />
          <span>Perkiraan Stok</span>
        </button>
      </div>

      {activeTab === 'forecast' ? (
        <div className="space-y-4">
          <Card className="space-y-4 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="w-full sm:w-auto">
                <p className="text-xs font-medium text-stone-600">Rentang Perkiraan</p>
                <div className="mt-1.5 grid grid-cols-3 gap-2 sm:inline-flex">
                  {FORECAST_HORIZON_OPTIONS.map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => setForecastDays(opt.days)}
                      className={`inline-flex min-h-[40px] items-center justify-center rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        forecastDays === opt.days
                          ? 'bg-sagumi-600 text-white shadow-sm'
                          : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="w-full sm:w-auto">
                <label
                  htmlFor="forecast-event-mode"
                  className="block text-xs font-medium text-stone-600"
                >
                  Simulasi Momen / Acara
                </label>
                <select
                  id="forecast-event-mode"
                  value={forecastEventMode}
                  onChange={(e) => setForecastEventMode(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-stone-800 focus:border-sagumi-500 focus:outline-none sm:min-h-[38px] sm:min-w-[230px] sm:py-1.5 sm:text-sm"
                >
                  {FORECAST_EVENT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="text-xs text-stone-500">
              <strong className="font-medium text-stone-700">{activeEventMeta.label}:</strong>{' '}
              {activeEventMeta.hint}.
            </p>
          </Card>

          {forecastLoading && !forecastData ? (
            <Card className="p-8">
              <Loader text="Menghitung perkiraan kebutuhan stok..." />
            </Card>
          ) : forecastError ? (
            <Card className="space-y-3 border-red-200 bg-red-50/60 p-6 text-center">
              <AlertCircle className="mx-auto h-9 w-9 text-red-600" />
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-red-900">
                  Perkiraan stok belum bisa dimuat
                </h2>
                <p className="text-sm text-red-700">{forecastError}</p>
              </div>
              <div className="pt-1">
                <Button size="sm" variant="outline" onClick={loadForecast}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Coba Lagi</span>
                </Button>
              </div>
            </Card>
          ) : forecastData && forecastSummary ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
                <Card className="p-4">
                  <p className="text-xs font-medium text-stone-600">
                    Total Siapkan Stok ({forecastData.horizon_days} hari)
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-sagumi-700">
                    {forecastSummary.totalRecommended} bks
                  </p>
                  <p className="mt-0.5 text-xs text-stone-600">
                    {forecastSummary.totalEventExtra > 0
                      ? `Rutin ${forecastSummary.totalRoutine} + Event +${forecastSummary.totalEventExtra} + Cadangan ${forecastSummary.totalSafetyBuffer} bks`
                      : `Rutin ${forecastSummary.totalRoutine} bks + Cadangan aman ${forecastSummary.totalSafetyBuffer} bks (15%)`}
                  </p>
                </Card>

                <Card className="p-4">
                  <p className="text-xs font-medium text-stone-600">Perkiraan Terjual</p>
                  <p className="mt-1.5 text-2xl font-bold text-stone-900">
                    {forecastSummary.totalPredicted} bks
                  </p>
                  <p className="mt-0.5 text-xs text-stone-600">
                    Mulai {formatShortDateId(forecastData.start_date)} · {activeEventMeta.label}
                  </p>
                </Card>

                <Card className="p-4">
                  <p className="text-xs font-medium text-stone-600">Prioritas Produksi Utama</p>
                  <p className="mt-1.5 truncate text-lg font-bold text-stone-900">
                    {forecastSummary.topItem?.product_name || '-'}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-600">
                    Disarankan {forecastSummary.topItem?.recommended_stock || 0} bks (
                    {forecastSummary.topItem?.avg_daily_sales || 0}/hari)
                  </p>
                </Card>
              </div>

              <Card className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-stone-900">
                      Rekomendasi Stok per Varian ({forecastData.horizon_days} Hari)
                    </h2>
                    <p className="text-xs text-stone-500">
                      Diurutkan dari varian dengan kebutuhan produksi terbanyak.
                    </p>
                  </div>
                  <Link
                    to="/admin/products"
                    className="inline-flex min-h-[36px] items-center gap-1 py-1.5 text-xs font-medium text-sagumi-700 hover:underline"
                  >
                    <span>Atur Stok Produk</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-stone-200/80 bg-stone-50 px-3 py-2 text-xs text-stone-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-sagumi-600" />
                    <span>Operasional Rutin (Mitra &amp; Satuan)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                    <span>Tambahan Persiapan Event</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    <span>Cadangan Pengaman (+15%)</span>
                  </span>
                </div>

                <div className="space-y-3">
                  {forecastSummary.sorted.map((item) => {
                    const recommended = item.recommended_stock || 0;
                    const totalBarPct = Math.max(
                      8,
                      Math.round((recommended / forecastSummary.maxRecommended) * 100),
                    );
                    const denom = Math.max(1, recommended);
                    const routinePct = (item.routineQty / denom) * 100;
                    const eventPct = (item.eventExtraQty / denom) * 100;
                    const bufferPct = (item.safetyBuffer / denom) * 100;
                    const baseline = item.baseline_predicted_demand ?? null;
                    const diffVsBaseline =
                      baseline && baseline > 0
                        ? Math.round(((item.predicted_demand - baseline) / baseline) * 100)
                        : null;

                    return (
                      <div
                        key={item.product_id}
                        className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/50 p-3.5"
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <p className="font-semibold text-stone-900">{item.product_name}</p>
                            <p className="text-xs text-stone-600">
                              Rata-rata {item.avg_daily_sales} bks/hari · Perkiraan laku{' '}
                              <strong className="text-stone-700">{item.predicted_demand} bks</strong>
                            </p>
                          </div>

                          <div className="text-left sm:text-right">
                            <span className="inline-flex items-center rounded-lg bg-sagumi-100 px-2.5 py-1 text-xs font-bold text-sagumi-800">
                              Siapkan {item.recommended_stock} bks
                            </span>
                            {baseline !== null && (
                              <p className="mt-1 text-xs text-stone-600">
                                Pola biasa: {baseline} bks
                                {forecastEventMode !== 'normal' && diffVsBaseline !== null && diffVsBaseline !== 0 ? (
                                  <span
                                    className={`ml-1 font-medium ${
                                      diffVsBaseline > 0 ? 'text-blue-700' : 'text-stone-600'
                                    }`}
                                  >
                                    ({diffVsBaseline > 0 ? `+${diffVsBaseline}%` : `${diffVsBaseline}%`})
                                  </span>
                                ) : null}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-200">
                          <div
                            className="flex h-full divide-x divide-white/80 overflow-hidden rounded-full transition-all"
                            style={{ width: `${totalBarPct}%` }}
                          >
                            {item.routineQty > 0 && (
                              <div
                                className="h-full bg-sagumi-600"
                                style={{ width: `${routinePct}%` }}
                                title={`Operasional Rutin (Mitra & Satuan): ${item.routineQty} bks`}
                              />
                            )}
                            {item.eventExtraQty > 0 && (
                              <div
                                className="h-full bg-blue-500"
                                style={{ width: `${eventPct}%` }}
                                title={`Tambahan Persiapan Event: +${item.eventExtraQty} bks`}
                              />
                            )}
                            {item.safetyBuffer > 0 && (
                              <div
                                className="h-full bg-emerald-500"
                                style={{ width: `${bufferPct}%` }}
                                title={`Cadangan Pengaman 15%: +${item.safetyBuffer} bks`}
                              />
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs">
                          <span className="inline-flex items-center gap-1 font-medium text-sagumi-800">
                            <span className="h-2 w-2 rounded-full bg-sagumi-600" />
                            <span>Rutin (Mitra &amp; Satuan): {item.routineQty} bks</span>
                          </span>
                          {item.eventExtraQty > 0 && (
                            <span className="inline-flex items-center gap-1 font-medium text-blue-700">
                              <span className="h-2 w-2 rounded-full bg-blue-500" />
                              <span>Tambahan Event: +{item.eventExtraQty} bks</span>
                            </span>
                          )}
                          {item.safetyBuffer > 0 && (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <span className="h-2 w-2 rounded-full bg-emerald-500" />
                              <span>Cadangan 15%: +{item.safetyBuffer} bks</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-start gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-600">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-sagumi-600" />
                  <p>
                    <strong className="font-medium text-stone-700">Operasional Rutin</strong>{' '}
                    menampilkan kebutuhan harian gabungan (restock toko mitra &amp; pembelian
                    satuan) dari pola historis sintetis UMKM, ditambah{' '}
                    <strong className="font-medium text-stone-700">Tambahan Event</strong> sesuai
                    momen yang dipilih dan cadangan pengaman 15%. Seiring pesanan digital
                    terkumpul otomatis di sistem Sagumi, kalibrasi berikutnya akan menyesuaikan
                    volume toko secara langsung tanpa catatan yang bolong.
                  </p>
                </div>
              </Card>
            </>
          ) : null}
        </div>
      ) : (
        <>
          <Card className="space-y-3 p-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                {PERIOD_OPTIONS.filter((opt) => opt.id !== 'custom').map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriodMode(opt.id)}
                    className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      periodMode === opt.id
                        ? 'bg-sagumi-600 text-white shadow-sm'
                        : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 sm:flex-1 sm:justify-between">
                <button
                  type="button"
                  onClick={() => setPeriodMode('custom')}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    periodMode === 'custom'
                      ? 'bg-sagumi-600 text-white shadow-sm'
                      : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Pilih Tanggal</span>
                </button>

                <div className="min-w-0 flex-1 sm:flex-initial">
                  <label htmlFor="analytics-product-filter" className="sr-only">
                    Filter Produk
                  </label>
                  <select
                    id="analytics-product-filter"
                    value={selectedProduct}
                    onChange={(e) => setSelectedProduct(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-stone-800 focus:border-sagumi-500 focus:outline-none sm:min-h-[38px] sm:min-w-[210px] sm:py-1.5 sm:text-sm"
                  >
                    <option value="all">Semua Produk</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {periodMode === 'custom' && (
              <div className="grid grid-cols-2 gap-2.5 border-t border-stone-100 pt-3 sm:flex sm:flex-wrap sm:items-end sm:gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-600">Dari Tanggal</span>
                  <input
                    type="date"
                    value={customStartDate}
                    max={shiftUtcDays(0)}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="block min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-stone-800 focus:border-sagumi-500 focus:outline-none sm:min-h-[38px] sm:w-auto sm:py-1.5 sm:text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-600">Sampai Tanggal</span>
                  <input
                    type="date"
                    value={customEndDate}
                    max={shiftUtcDays(0)}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="block min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-stone-800 focus:border-sagumi-500 focus:outline-none sm:min-h-[38px] sm:w-auto sm:py-1.5 sm:text-sm"
                  />
                </label>
                {customDateError && (
                  <p className="col-span-2 text-xs text-red-600 sm:col-span-1">{customDateError}</p>
                )}
              </div>
            )}
          </Card>

          {loading && !summary ? (
            <Card className="p-8">
              <Loader text="Memuat laporan penjualan..." />
            </Card>
          ) : error ? (
            <Card className="space-y-3 border-red-200 bg-red-50/60 p-6 text-center">
              <AlertCircle className="mx-auto h-9 w-9 text-red-600" />
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-red-900">Gagal memuat laporan penjualan</h2>
                <p className="text-sm text-red-700">{error}</p>
              </div>
              <div className="pt-1">
                <Button size="sm" variant="outline" onClick={loadAnalytics}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Coba Lagi</span>
                </Button>
              </div>
            </Card>
          ) : summary ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <Card className="p-4">
                  <div className="flex items-center justify-between text-stone-600">
                    <span className="text-xs font-medium">Total Penjualan</span>
                    <Wallet className="h-4 w-4 text-sagumi-600" />
                  </div>
                  <p className="mt-1.5 text-xl font-bold text-sagumi-700 sm:text-2xl">
                    {formatRupiah(summary.total_revenue)}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-600">Omzet bersih periode ini</p>
                </Card>

                <Card className="p-4">
                  <div className="flex items-center justify-between text-stone-600">
                    <span className="text-xs font-medium">Jumlah Pesanan</span>
                    <ShoppingBag className="h-4 w-4 text-stone-500" />
                  </div>
                  <p className="mt-1.5 text-xl font-bold text-stone-900 sm:text-2xl">
                    {summary.total_orders}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-600">Pesanan aktif &amp; selesai</p>
                </Card>

                <Card className="p-4">
                  <div className="flex items-center justify-between text-stone-600">
                    <span className="text-xs font-medium">Rata-rata Belanja</span>
                    <TrendingUp className="h-4 w-4 text-stone-500" />
                  </div>
                  <p className="mt-1.5 text-xl font-bold text-stone-900 sm:text-2xl">
                    {formatRupiah(summary.average_order_value)}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-600">Rata-rata per pesanan</p>
                </Card>

                <Card
                  className={`p-4 ${
                    pendingCount > 0 ? 'border-amber-200 bg-amber-50/70' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-stone-600">
                    <span className="text-xs font-medium">Perlu Dicek</span>
                    <Package
                      className={`h-4 w-4 ${
                        pendingCount > 0 ? 'text-amber-700' : 'text-stone-400'
                      }`}
                    />
                  </div>
                  <p
                    className={`mt-1.5 text-xl font-bold sm:text-2xl ${
                      pendingCount > 0 ? 'text-amber-800' : 'text-stone-900'
                    }`}
                  >
                    {pendingCount}
                  </p>
                  <Link
                    to="/admin?status=MENUNGGU_KONFIRMASI"
                    className="mt-0.5 inline-flex min-h-[36px] items-center gap-1 py-1.5 text-xs font-medium text-sagumi-700 hover:underline"
                  >
                    <span>Lihat Antrian</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </Card>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-sagumi-200 bg-sagumi-50/70 px-4 py-3 text-sm text-sagumi-900">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-sagumi-600" />
                {highlight?.bestDay ? (
                  <p>
                    Dalam <span className="font-medium">{effectiveRange.label}</span>, penjualan
                    paling ramai terjadi pada{' '}
                    <strong className="font-semibold">
                      {formatDayMonthWeekdayId(highlight.bestDay.date)}
                    </strong>{' '}
                    ({formatRupiah(highlight.bestDay.total_revenue)} ·{' '}
                    {highlight.bestDay.total_orders} pesanan)
                    {highlight.topProduct ? (
                      <>
                        {' '}
                        dengan produk paling laris{' '}
                        <strong className="font-semibold">{highlight.topProduct.name}</strong> (
                        {highlight.topProduct.total_qty} terjual).
                      </>
                    ) : (
                      '.'
                    )}
                  </p>
                ) : (
                  <p>
                    Belum ada transaksi aktif pada periode{' '}
                    <span className="font-medium">{effectiveRange.label}</span>
                    {selectedProduct !== 'all' ? ' untuk produk yang dipilih' : ''}. Coba pilih
                    rentang tanggal lain atau semua produk.
                  </p>
                )}
              </div>

              <div className="grid gap-6 lg:grid-cols-3">
                <Card className="p-5 lg:col-span-2">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-semibold text-stone-900">Grafik Penjualan Harian</h2>
                      <p className="text-xs text-stone-500">
                        Arahkan kursor atau ketuk grafik untuk melihat rincian per hari.
                      </p>
                    </div>

                    <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setChartMetric('total_revenue')}
                        className={`min-h-[40px] rounded-md px-3 py-1.5 font-medium transition-colors sm:min-h-[32px] sm:py-1 ${
                          chartMetric === 'total_revenue'
                            ? 'bg-white text-sagumi-700 shadow-sm'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        Omzet (Rp)
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartMetric('total_orders')}
                        className={`min-h-[40px] rounded-md px-3 py-1.5 font-medium transition-colors sm:min-h-[32px] sm:py-1 ${
                          chartMetric === 'total_orders'
                            ? 'bg-white text-sagumi-700 shadow-sm'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        Jumlah Pesanan
                      </button>
                    </div>
                  </div>

                  {hasChartData ? (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={trendPoints} margin={{ top: 16, right: 24, left: 4, bottom: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                          <XAxis
                            dataKey="date"
                            tick={{ fontSize: 12, fill: '#57534e' }}
                            tickFormatter={formatShortDateId}
                            minTickGap={18}
                          />
                          <YAxis
                            width={74}
                            tick={{ fontSize: 12, fill: '#57534e' }}
                            allowDecimals={chartMetric !== 'total_orders'}
                            tickFormatter={(val) => formatYAxisTick(val, chartMetric)}
                          />
                          <Tooltip content={<SalesTooltip />} />
                          <Area
                            type="monotone"
                            dataKey={chartMetric}
                            stroke="#c46628"
                            fill="#faeee0"
                            strokeWidth={2}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 text-center">
                      <BarChart3 className="h-8 w-8 text-stone-400" />
                      <p className="mt-2 text-sm font-medium text-stone-700">
                        Belum ada data grafik di periode ini
                      </p>
                      <p className="mt-0.5 text-xs text-stone-500">
                        Grafik akan muncul otomatis setelah ada pesanan aktif.
                      </p>
                    </div>
                  )}
                </Card>

                <Card className="space-y-4 p-5">
                  <div>
                    <h2 className="font-semibold text-stone-900">Produk Terlaris</h2>
                    <p className="text-xs text-stone-500">Urutan berdasarkan total penjualan.</p>
                  </div>

                  {topProducts.length > 0 ? (
                    <div className="space-y-3.5">
                      {topProducts.map((prod, idx) => {
                        const widthPct = Math.max(
                          6,
                          Math.round((prod.total_revenue / maxTopRevenue) * 100),
                        );

                        return (
                          <div key={prod.product_id || prod.name} className="space-y-1.5 text-sm">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate font-medium text-stone-900">
                                  {idx + 1}. {prod.name}
                                </p>
                                <p className="text-xs text-stone-500">{prod.total_qty} terjual</p>
                              </div>
                              <span className="shrink-0 font-semibold text-sagumi-700">
                                {formatRupiah(prod.total_revenue)}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                              <div
                                className="h-full rounded-full bg-sagumi-500 transition-all"
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 p-6 text-center text-xs text-stone-500">
                      Belum ada produk terjual pada periode ini.
                    </div>
                  )}
                </Card>
              </div>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
