import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Copy,
  ExternalLink,
  Eye,
  ImageOff,
  Loader2,
  MessageCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  fetchAdminOrderDetail,
  fetchAdminOrders,
  formatDateTime,
  formatRupiah,
  parseApiError,
  updateAdminOrderStatus,
} from '../lib/api';
import { buildCustomerStatusWhatsAppUrl } from '../lib/whatsapp';
import { useCart } from '../lib/CartContext';
import { Button, Card, Loader, StatusBadge, Textarea } from '../components/ui';

const PAGE_LIMIT = 20;

const NEXT_STATUS = {
  MENUNGGU_KONFIRMASI: 'DIPROSES',
  DIPROSES: 'SIAP_DIKIRIM',
  SIAP_DIKIRIM: 'SELESAI',
};

const STATUS_LABELS = {
  MENUNGGU_KONFIRMASI: 'Menunggu Konfirmasi',
  DIPROSES: 'Diproses',
  SIAP_DIKIRIM: 'Siap Dikirim',
  SELESAI: 'Selesai',
  DIBATALKAN: 'Dibatalkan',
};

const CAN_CANCEL = new Set(['MENUNGGU_KONFIRMASI', 'DIPROSES']);

const STATUS_TABS = [
  { key: 'MENUNGGU_KONFIRMASI', label: 'Menunggu Konfirmasi' },
  { key: 'DIPROSES', label: 'Diproses' },
  { key: 'SIAP_DIKIRIM', label: 'Siap Dikirim' },
  { key: 'SELESAI', label: 'Selesai' },
  { key: 'DIBATALKAN', label: 'Dibatalkan' },
  { key: 'ALL', label: 'Semua' },
];

const VALID_STATUS_SET = new Set(STATUS_TABS.map((t) => t.key));

function getInactiveBadgeClass(statusKey, count) {
  if (count === 0) return 'bg-stone-100 text-stone-500';
  if (statusKey === 'MENUNGGU_KONFIRMASI') {
    return 'bg-amber-100 text-amber-800 border border-amber-200';
  }
  if (statusKey === 'DIPROSES') return 'bg-blue-100 text-blue-700';
  if (statusKey === 'SIAP_DIKIRIM') return 'bg-purple-100 text-purple-700';
  return 'bg-stone-100 text-stone-600';
}

function formatItemSummary(items) {
  if (!items || items.length === 0) return '-';
  const first = `${items[0].qty}x ${items[0].product_name}`;
  if (items.length === 1) return first;
  return `${first} (+${items.length - 1} lainnya)`;
}

function buildPackingText(order) {
  const itemLines = (order.items || [])
    .map((item) => `- ${item.qty}x ${item.product_name}`)
    .join('\n');

  const lines = [
    `Kode: ${order.reference_code}`,
    `Nama: ${order.customer_name}`,
    `HP/WA: ${order.customer_phone}`,
    `Alamat: ${order.address}`,
    'Item:',
    itemLines || '-',
    `Total: ${formatRupiah(order.total)}`,
  ];

  if (order.notes) {
    lines.push(`Catatan: ${order.notes}`);
  }
  return lines.join('\n');
}

export default function AdminDashboardPage() {
  const { showToast } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawStatusParam = (searchParams.get('status') || '').toUpperCase();
  const statusFilter = VALID_STATUS_SET.has(rawStatusParam)
    ? rawStatusParam
    : 'MENUNGGU_KONFIRMASI';

  const [orders, setOrders] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_LIMIT, total: 0 });
  const [statusCounts, setStatusCounts] = useState(null);
  const [page, setPage] = useState(1);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [proofLoadError, setProofLoadError] = useState(false);

  const [statusNote, setStatusNote] = useState('');
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [updateError, setUpdateError] = useState('');

  const listSeqRef = useRef(0);
  const detailSeqRef = useRef(0);
  const lastLoadedAtRef = useRef(0);

  const loadOrders = useCallback(async ({ silent = false } = {}) => {
    const seq = ++listSeqRef.current;
    if (!silent) {
      setLoadingList(true);
      setListError('');
    }

    try {
      const result = await fetchAdminOrders({
        status: statusFilter,
        page,
        limit: PAGE_LIMIT,
      });
      if (seq !== listSeqRef.current) return;
      setOrders(result.orders);
      setMeta(result.meta);
      if (result.meta?.status_counts) {
        setStatusCounts(result.meta.status_counts);
      }
      lastLoadedAtRef.current = Date.now();
    } catch (err) {
      if (seq !== listSeqRef.current) return;
      if (err?.response?.status === 401) return;
      if (!silent) {
        setListError(parseApiError(err).message);
      }
    } finally {
      if (seq === listSeqRef.current && !silent) {
        setLoadingList(false);
      }
    }
  }, [statusFilter, page]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastLoadedAtRef.current >= 5000
      ) {
        loadOrders({ silent: true });
      }
    };

    const handleServiceWorkerMessage = (event) => {
      const msgType = event.data?.type;
      if (msgType === 'SAGUMI_NEW_ORDER') {
        loadOrders({ silent: true });
        const payload = event.data?.payload;
        if (payload?.type === 'new_order') {
          const label = payload.reference_code
            ? `${payload.reference_code}`
            : 'cek antrian Menunggu Konfirmasi';
          showToast(`Pesanan baru masuk (${label})`);
        }
      } else if (msgType === 'SAGUMI_OPEN_ORDERS') {
        if (statusFilter !== 'MENUNGGU_KONFIRMASI' || page !== 1) {
          setPage(1);
          setSearchParams({ status: 'MENUNGGU_KONFIRMASI' });
        } else {
          loadOrders({ silent: true });
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : null;
    sw?.addEventListener('message', handleServiceWorkerMessage);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      sw?.removeEventListener('message', handleServiceWorkerMessage);
    };
  }, [loadOrders, page, setSearchParams, showToast, statusFilter]);

  const loadOrderDetail = useCallback(async (orderId) => {
    const seq = ++detailSeqRef.current;
    setLoadingDetail(true);
    setDetailError('');
    setProofLoadError(false);

    try {
      const data = await fetchAdminOrderDetail(orderId);
      if (seq !== detailSeqRef.current) return;
      setDetail(data);
    } catch (err) {
      if (seq !== detailSeqRef.current) return;
      if (err?.response?.status === 401) return;
      setDetailError(parseApiError(err).message);
    } finally {
      if (seq === detailSeqRef.current) {
        setLoadingDetail(false);
      }
    }
  }, []);

  const closeModal = useCallback(() => {
    detailSeqRef.current += 1;
    setSelectedOrderId(null);
    setDetail(null);
    setDetailError('');
    setProofLoadError(false);
    setStatusNote('');
    setConfirmingCancel(false);
    setUpdateError('');
  }, []);

  useEffect(() => {
    if (!selectedOrderId) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeModal();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedOrderId, closeModal]);

  function handleOpenDetail(orderId) {
    setSelectedOrderId(orderId);
    setDetail(null);
    setStatusNote('');
    setConfirmingCancel(false);
    setUpdateError('');
    loadOrderDetail(orderId);
  }

  function handleFilterChange(opt) {
    if (opt === statusFilter) return;
    setPage(1);
    setSearchParams({ status: opt });
  }

  async function handleCopyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      showToast('Gagal menyalin ke clipboard');
    }
  }

  async function handleStatusUpdate(orderId, nextStatus, note = '') {
    setUpdatingOrderId(orderId);
    setUpdateError('');

    try {
      await updateAdminOrderStatus(orderId, { status: nextStatus, note });
      showToast(`Status pesanan diubah ke ${STATUS_LABELS[nextStatus] || nextStatus}`);
      setStatusNote('');
      setConfirmingCancel(false);
      await Promise.all([
        loadOrders(),
        selectedOrderId === orderId ? loadOrderDetail(orderId) : Promise.resolve(),
      ]);
    } catch (err) {
      if (err?.response?.status === 401) return;
      const parsed = parseApiError(err);
      if (selectedOrderId === orderId) {
        setUpdateError(parsed.message);
      } else {
        showToast(parsed.message);
      }
    } finally {
      setUpdatingOrderId(null);
    }
  }

  const totalOrders = meta.total || 0;
  const totalPages = Math.max(1, Math.ceil(totalOrders / (meta.limit || PAGE_LIMIT)));
  const startItem = totalOrders === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const endItem = totalOrders === 0 ? 0 : Math.min(totalOrders, startItem + orders.length - 1);
  const whatsappUrl = detail ? buildCustomerStatusWhatsAppUrl(detail) : null;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-bold text-stone-900">Antrian Pesanan</h1>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loadingList}
            aria-label="Perbarui antrian pesanan"
            title="Perbarui antrian pesanan"
            className="h-9 min-h-[36px] w-9 shrink-0 px-0 sm:w-auto sm:px-3"
            onClick={() => loadOrders()}
          >
            <RefreshCw className={`h-4 w-4 ${loadingList ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Perbarui</span>
          </Button>
        </div>
        <p className="text-sm text-stone-600">
          Pesanan diproses berurutan dari yang paling awal masuk.
        </p>
      </div>

      <div className="relative">
        <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1 pr-6 sm:flex-wrap sm:overflow-visible sm:pb-0 sm:pr-0">
          {STATUS_TABS.map(({ key, label }) => {
            const isActive = statusFilter === key;
            const count = statusCounts?.[key];
            const needsAttention = !isActive && key === 'MENUNGGU_KONFIRMASI' && count > 0;

            return (
              <button
                key={key}
                type="button"
                onClick={() => handleFilterChange(key)}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium transition-colors sm:py-1.5 ${
                  isActive
                    ? 'bg-sagumi-600 text-white shadow-sm'
                    : needsAttention
                      ? 'border border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100/70'
                      : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <span>{label}</span>
                {typeof count === 'number' && (
                  <span
                    className={`inline-flex min-w-[1.35rem] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums leading-none ${
                      isActive ? 'bg-white/20 text-white' : getInactiveBadgeClass(key, count)
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-stone-50 to-transparent sm:hidden"
        />
      </div>

      {loadingList && orders.length === 0 ? (
        <Card className="p-6">
          <Loader text="Memuat antrian pesanan..." />
        </Card>
      ) : listError ? (
        <Card className="space-y-3 border-red-200 bg-red-50/60 p-6 text-center">
          <AlertCircle className="mx-auto h-9 w-9 text-red-600" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-red-900">Gagal memuat antrian pesanan</h2>
            <p className="text-sm text-red-700">{listError}</p>
          </div>
          <div className="pt-1">
            <Button size="sm" variant="outline" onClick={loadOrders}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Lagi</span>
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {/* Mobile Queue Cards (< md) */}
          <div className="space-y-3 md:hidden">
            {orders.map((order) => {
              const isUpdating = updatingOrderId === order.id;
              const nextStatus = NEXT_STATUS[order.status];

              return (
                <Card key={order.id} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1.5">
                    <div className="min-w-0">
                      <p className="whitespace-nowrap font-mono text-sm font-bold text-sagumi-700">
                        {order.reference_code}
                      </p>
                      <p className="text-xs text-stone-600">
                        {formatDateTime(order.created_at)}
                      </p>
                    </div>
                    <StatusBadge status={order.status} label={STATUS_LABELS[order.status]} />
                  </div>

                  <div className="space-y-1 text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-semibold text-stone-900">{order.customer_name}</p>
                      <span className="text-xs text-stone-500">{order.customer_phone}</span>
                    </div>
                    <p className="text-xs text-stone-600">{formatItemSummary(order.items)}</p>
                    <p className="pt-0.5 text-sm font-bold text-stone-900">
                      {formatRupiah(order.total)}
                    </p>
                  </div>

                  <div className="flex gap-2 border-t border-stone-100 pt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-[40px] flex-1"
                      onClick={() => handleOpenDetail(order.id)}
                    >
                      <Eye className="h-4 w-4" />
                      <span>Detail &amp; Bukti</span>
                    </Button>
                    {nextStatus && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isUpdating}
                        className="min-h-[40px] flex-1"
                        onClick={() => handleStatusUpdate(order.id, nextStatus)}
                      >
                        {isUpdating && <Loader2 className="h-4 w-4 animate-spin" />}
                        <span>→ {STATUS_LABELS[nextStatus]}</span>
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
            {orders.length === 0 && (
              <Card className="p-8 text-center text-sm text-stone-500">
                Tidak ada pesanan pada status ini.
              </Card>
            )}
          </div>

          {/* Desktop Queue Table (md+) */}
          <Card className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-3">Waktu Masuk</th>
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Pelanggan</th>
                  <th className="px-4 py-3">Ringkasan Item</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {orders.map((order) => {
                  const isUpdating = updatingOrderId === order.id;
                  const nextStatus = NEXT_STATUS[order.status];

                  return (
                    <tr key={order.id} className="hover:bg-stone-50">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-500">
                        {formatDateTime(order.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-medium">
                        {order.reference_code}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-stone-900">{order.customer_name}</p>
                        <p className="text-xs text-stone-500">{order.customer_phone}</p>
                      </td>
                      <td className="px-4 py-3 text-stone-600">
                        {formatItemSummary(order.items)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium">
                        {formatRupiah(order.total)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusBadge status={order.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenDetail(order.id)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Detail</span>
                          </Button>
                          {nextStatus && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isUpdating}
                              onClick={() => handleStatusUpdate(order.id, nextStatus)}
                            >
                              {isUpdating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                              <span>→ {STATUS_LABELS[nextStatus]}</span>
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-stone-500">
                      Tidak ada pesanan pada status ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>

          <div className="flex flex-col items-center gap-2.5 text-center text-xs text-stone-600">
            <p>
              {totalOrders > 0
                ? `Menampilkan ${startItem}–${endItem} dari ${totalOrders} pesanan · Halaman ${page} dari ${totalPages}`
                : 'Menampilkan 0 dari 0 pesanan · Halaman 1 dari 1'}
            </p>
            <div className="flex items-center justify-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loadingList || page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Sebelumnya</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loadingList || page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <span>Berikutnya</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </>
      )}

      {selectedOrderId &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
            onClick={closeModal}
          >
            <div className="w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
              <Card className="flex max-h-[90vh] flex-col overflow-hidden">
                {loadingDetail && !detail ? (
                  <div className="p-6">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={closeModal}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
                        aria-label="Tutup"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                    <Loader text="Memuat detail pesanan..." />
                  </div>
                ) : detailError && !detail ? (
                  <div className="space-y-4 p-6">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-semibold text-red-900">
                        Gagal memuat detail pesanan
                      </h2>
                      <button
                        type="button"
                        onClick={closeModal}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
                        aria-label="Tutup"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                  <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <span>{detailError}</span>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => loadOrderDetail(selectedOrderId)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Coba Lagi</span>
                    </Button>
                    <Button size="sm" variant="outline" onClick={closeModal}>
                      Tutup
                    </Button>
                  </div>
                </div>
              ) : detail ? (
                <>
                  {/* Sticky Header */}
                  <div className="shrink-0 border-b border-stone-100 bg-white px-5 pb-3.5 pt-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <p className="whitespace-nowrap font-mono text-sm font-bold text-sagumi-700">
                        {detail.reference_code}
                      </p>
                      <button
                        type="button"
                        onClick={closeModal}
                        className="-mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
                        aria-label="Tutup"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                    <h2 className="break-words text-lg font-bold leading-snug text-stone-900">
                      {detail.customer_name}
                    </h2>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                      <StatusBadge status={detail.status} label={STATUS_LABELS[detail.status]} />
                      <span className="text-xs text-stone-600">
                        Masuk: {formatDateTime(detail.created_at)}
                      </span>
                    </div>
                  </div>

                  {/* Scrollable Body */}
                  <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
                    <div className="space-y-3 rounded-lg border border-stone-100 bg-stone-50/70 p-3.5 text-sm text-stone-700">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="min-w-0">
                            <strong className="text-stone-900">HP/WA:</strong>{' '}
                            <span className="tabular-nums">{detail.customer_phone}</span>
                          </p>
                          {whatsappUrl && (
                            <a
                              href={whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="Hubungi pembeli via WhatsApp"
                              title="Hubungi pembeli via WhatsApp"
                              className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                        </div>
                        <p>
                          <strong className="text-stone-900">Alamat:</strong> {detail.address}
                        </p>
                        {detail.notes && (
                          <p>
                            <strong className="text-stone-900">Catatan:</strong> {detail.notes}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 border-t border-stone-200/70 pt-3">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full"
                          onClick={() =>
                            handleCopyText(detail.customer_phone, 'Nomor HP berhasil disalin')
                          }
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Salin No. HP</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full"
                          onClick={() =>
                            handleCopyText(buildPackingText(detail), 'Info paket berhasil disalin')
                          }
                        >
                          <ClipboardCopy className="h-3.5 w-3.5" />
                          <span>Salin Info Paket</span>
                        </Button>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-stone-800">Item Pesanan</h3>
                      <ul className="mt-2 space-y-1.5 text-sm text-stone-700">
                        {(detail.items || []).map((item, idx) => (
                          <li key={item.id || idx} className="flex justify-between gap-2">
                            <span>
                              {item.qty}x {item.product_name}{' '}
                              <span className="whitespace-nowrap text-xs text-stone-400">
                                (@ {formatRupiah(item.unit_price)})
                              </span>
                            </span>
                            <span className="shrink-0 font-medium text-stone-900">
                              {formatRupiah(item.line_total)}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-3 flex justify-between border-t border-stone-100 pt-2 text-sm font-bold text-stone-900">
                        <span>Total</span>
                        <span className="text-sagumi-700">{formatRupiah(detail.total)}</span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-stone-800">Bukti Transfer</h3>
                        {detail.payment_proof_signed_url && !proofLoadError && (
                          <a
                            href={detail.payment_proof_signed_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[36px] items-center gap-1 py-1.5 text-xs font-medium text-sagumi-700 hover:underline"
                          >
                            <span>Buka ukuran penuh</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>

                      {detail.payment_proof_signed_url && !proofLoadError ? (
                        <div className="rounded-xl border border-stone-200 bg-stone-50 p-2">
                          <img
                            src={detail.payment_proof_signed_url}
                            alt={`Bukti transfer ${detail.reference_code}`}
                            className="max-h-72 w-full rounded-lg border border-stone-100 bg-white object-contain"
                            onError={() => setProofLoadError(true)}
                          />
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-300 bg-stone-50 p-5 text-center text-xs text-stone-500">
                          <ImageOff className="h-6 w-6 text-stone-400" />
                          <p>
                            {proofLoadError
                              ? 'Gambar bukti transfer gagal dimuat dari penyimpanan.'
                              : 'Bukti transfer tidak tersedia untuk pesanan ini.'}
                          </p>
                          {detail.payment_proof_url && (
                            <p className="font-mono text-[11px] text-stone-400">
                              {detail.payment_proof_url}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-stone-800">Riwayat Status</h3>
                      {detail.history?.length ? (
                        <ol className="mt-2 space-y-2.5 border-l-2 border-sagumi-200 pl-4 text-sm">
                          {detail.history.map((h, idx) => (
                            <li key={h.id || idx}>
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <p className="font-medium text-stone-900">
                                  {STATUS_LABELS[h.status] || h.status.replaceAll('_', ' ')}
                                </p>
                                <span className="text-xs text-stone-400">
                                  {formatDateTime(h.created_at)}
                                </span>
                              </div>
                              {h.note && <p className="text-xs text-stone-600">{h.note}</p>}
                              {h.changed_by && (
                                <p className="text-xs text-stone-500">Oleh: {h.changed_by}</p>
                              )}
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="mt-2 text-xs text-stone-500">Belum ada riwayat status.</p>
                      )}
                    </div>

                    {(NEXT_STATUS[detail.status] || CAN_CANCEL.has(detail.status)) && (
                      <Textarea
                        id="status-update-note"
                        name="status_note"
                        label="Catatan Perubahan Status (Opsional)"
                        rows={2}
                        maxLength={500}
                        disabled={updatingOrderId === detail.id}
                        value={statusNote}
                        onChange={(e) => {
                          setStatusNote(e.target.value);
                          if (updateError) setUpdateError('');
                        }}
                        placeholder="Catatan opsional, mis. Bukti transfer valid, segera diproses..."
                      />
                    )}
                  </div>

                  {/* Sticky Footer (hidden when there are no actions; X closes the dialog) */}
                  {(NEXT_STATUS[detail.status] || CAN_CANCEL.has(detail.status) || updateError) && (
                  <div className="shrink-0 space-y-3 border-t border-stone-100 bg-white px-5 py-3.5">
                    {updateError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                        <span>{updateError}</span>
                      </div>
                    )}

                    {confirmingCancel ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5">
                        <p className="text-xs font-medium text-red-900">
                          Yakin batalkan pesanan ini? Status tidak dapat dikembalikan.
                        </p>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={updatingOrderId === detail.id}
                            onClick={() => setConfirmingCancel(false)}
                          >
                            Kembali
                          </Button>
                          <button
                            type="button"
                            disabled={updatingOrderId === detail.id}
                            onClick={() =>
                              handleStatusUpdate(detail.id, 'DIBATALKAN', statusNote)
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60 sm:text-sm"
                          >
                            {updatingOrderId === detail.id && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            <span>Ya, Batalkan Pesanan</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2 sm:flex-row-reverse sm:items-center sm:justify-between">
                        {NEXT_STATUS[detail.status] && (
                          <Button
                            size="sm"
                            disabled={updatingOrderId === detail.id}
                            className="w-full sm:w-auto"
                            onClick={() =>
                              handleStatusUpdate(detail.id, NEXT_STATUS[detail.status], statusNote)
                            }
                          >
                            {updatingOrderId === detail.id && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            <span>Ubah ke {STATUS_LABELS[NEXT_STATUS[detail.status]]}</span>
                          </Button>
                        )}
                        {CAN_CANCEL.has(detail.status) && (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={updatingOrderId === detail.id}
                            className="w-full sm:w-auto"
                            onClick={() => setConfirmingCancel(true)}
                          >
                            Batalkan Pesanan
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  )}
                </>
              ) : null}
              </Card>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
