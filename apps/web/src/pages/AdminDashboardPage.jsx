import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  ImageOff,
  Loader2,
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
import { useCart } from '../lib/CartContext';
import { Button, Card, Loader, StatusBadge, Textarea } from '../components/ui';

const PAGE_LIMIT = 20;

const NEXT_STATUS = {
  MENUNGGU_KONFIRMASI: 'DIPROSES',
  DIPROSES: 'SIAP_DIKIRIM',
  SIAP_DIKIRIM: 'SELESAI',
};

const CAN_CANCEL = new Set(['MENUNGGU_KONFIRMASI', 'DIPROSES']);

const FILTER_OPTIONS = [
  'ALL',
  'MENUNGGU_KONFIRMASI',
  'DIPROSES',
  'SIAP_DIKIRIM',
  'SELESAI',
  'DIBATALKAN',
];

export default function AdminDashboardPage() {
  const { showToast } = useCart();

  const [orders, setOrders] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_LIMIT, total: 0 });
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [proofLoadError, setProofLoadError] = useState(false);

  const [statusNote, setStatusNote] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [updateError, setUpdateError] = useState('');

  const listSeqRef = useRef(0);
  const detailSeqRef = useRef(0);

  const loadOrders = useCallback(async () => {
    const seq = ++listSeqRef.current;
    setLoadingList(true);
    setListError('');

    try {
      const result = await fetchAdminOrders({
        status: statusFilter,
        page,
        limit: PAGE_LIMIT,
      });
      if (seq !== listSeqRef.current) return;
      setOrders(result.orders);
      setMeta(result.meta);
    } catch (err) {
      if (seq !== listSeqRef.current) return;
      if (err?.response?.status === 401) return;
      setListError(parseApiError(err).message);
    } finally {
      if (seq === listSeqRef.current) {
        setLoadingList(false);
      }
    }
  }, [statusFilter, page]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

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
    setUpdateError('');
    loadOrderDetail(orderId);
  }

  function handleFilterChange(opt) {
    if (opt === statusFilter) return;
    setStatusFilter(opt);
    setPage(1);
  }

  async function handleStatusUpdate(orderId, nextStatus, note = '') {
    setUpdatingOrderId(orderId);
    setUpdateError('');

    try {
      await updateAdminOrderStatus(orderId, { status: nextStatus, note });
      showToast(`Status pesanan diubah ke ${nextStatus.replaceAll('_', ' ')}`);
      setStatusNote('');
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

  const pendingOnPage = orders.filter((o) => o.status === 'MENUNGGU_KONFIRMASI').length;
  const nonCancelledRevenue = orders
    .filter((o) => o.status !== 'DIBATALKAN')
    .reduce((sum, o) => sum + (o.total || 0), 0);

  const totalOrders = meta.total || 0;
  const totalPages = Math.max(1, Math.ceil(totalOrders / (meta.limit || PAGE_LIMIT)));
  const startItem = totalOrders === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const endItem = totalOrders === 0 ? 0 : Math.min(totalOrders, startItem + orders.length - 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Antrian Pesanan (FIFO)</h1>
          <p className="text-sm text-stone-500">
            Pesanan diurutkan dari waktu masuk paling awal (<code className="font-mono">created_at ASC</code>).
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loadingList}
          onClick={loadOrders}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
          <span>Perbarui</span>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-stone-500">Total Pesanan (Filter)</p>
          <p className="mt-1 text-2xl font-bold text-stone-900">{totalOrders}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-stone-500">Menunggu Konfirmasi (Halaman Ini)</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{pendingOnPage}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-stone-500">Nilai Non-Batal (Halaman Ini)</p>
          <p className="mt-1 text-2xl font-bold text-sagumi-700">
            {formatRupiah(nonCancelledRevenue)}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt}
            type="button"
            onClick={() => handleFilterChange(opt)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              statusFilter === opt
                ? 'bg-sagumi-600 text-white'
                : 'border border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
            }`}
          >
            {opt === 'ALL' ? 'Semua' : opt.replaceAll('_', ' ')}
          </button>
        ))}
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
          <Card className="overflow-x-auto">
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
                        {(order.items || []).map((i) => `${i.qty}x ${i.product_name}`).join(', ') || '-'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium">
                        {formatRupiah(order.total)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusBadge status={order.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="flex items-center gap-1.5">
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
                              {isUpdating ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : null}
                              <span>→ {nextStatus.replaceAll('_', ' ')}</span>
                            </Button>
                          )}
                          {CAN_CANCEL.has(order.status) && (
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={isUpdating}
                              onClick={() => handleStatusUpdate(order.id, 'DIBATALKAN')}
                            >
                              Batal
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
                      Tidak ada pesanan pada filter status ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600">
            <p>
              {totalOrders > 0
                ? `Menampilkan ${startItem}–${endItem} dari ${totalOrders} pesanan · Halaman ${page} dari ${totalPages}`
                : 'Menampilkan 0 dari 0 pesanan · Halaman 1 dari 1'}
            </p>
            <div className="flex items-center gap-2">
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

      {selectedOrderId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={closeModal}
        >
          <Card
            className="max-h-[90vh] w-full max-w-2xl space-y-5 overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            {loadingDetail && !detail ? (
              <div className="space-y-3">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="rounded p-1 text-stone-500 hover:bg-stone-100"
                    aria-label="Tutup"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <Loader text="Memuat detail pesanan..." />
              </div>
            ) : detailError && !detail ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-red-900">Gagal memuat detail pesanan</h2>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="rounded p-1 text-stone-500 hover:bg-stone-100"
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
                  <Button size="sm" variant="outline" onClick={() => loadOrderDetail(selectedOrderId)}>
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
                <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-4">
                  <div>
                    <p className="font-mono text-sm font-bold text-sagumi-700">
                      {detail.reference_code}
                    </p>
                    <h2 className="text-lg font-bold text-stone-900">{detail.customer_name}</h2>
                    <p className="text-xs text-stone-500">
                      Masuk: {formatDateTime(detail.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={detail.status} />
                    <button
                      type="button"
                      onClick={closeModal}
                      className="rounded p-1 text-stone-500 hover:bg-stone-100"
                      aria-label="Tutup"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                <div className="grid gap-2 rounded-lg border border-stone-100 bg-stone-50/70 p-3.5 text-sm text-stone-700">
                  <p>
                    <strong className="text-stone-900">HP/WA:</strong> {detail.customer_phone}
                  </p>
                  <p>
                    <strong className="text-stone-900">Alamat:</strong> {detail.address}
                  </p>
                  {detail.notes && (
                    <p>
                      <strong className="text-stone-900">Catatan:</strong> {detail.notes}
                    </p>
                  )}
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-stone-800">Item Pesanan</h3>
                  <ul className="mt-2 space-y-1.5 text-sm text-stone-700">
                    {(detail.items || []).map((item, idx) => (
                      <li key={item.id || idx} className="flex justify-between gap-2">
                        <span>
                          {item.qty}x {item.product_name}{' '}
                          <span className="text-xs text-stone-400">
                            (@ {formatRupiah(item.unit_price)})
                          </span>
                        </span>
                        <span className="font-medium text-stone-900">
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
                        className="inline-flex items-center gap-1 text-xs font-medium text-sagumi-700 hover:underline"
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
                              {h.status.replaceAll('_', ' ')}
                            </p>
                            <span className="text-xs text-stone-400">
                              {formatDateTime(h.created_at)}
                            </span>
                          </div>
                          {h.note && <p className="text-xs text-stone-600">{h.note}</p>}
                          {h.changed_by && (
                            <p className="text-[11px] text-stone-400">Oleh: {h.changed_by}</p>
                          )}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-2 text-xs text-stone-500">Belum ada riwayat status.</p>
                  )}
                </div>

                {(NEXT_STATUS[detail.status] || CAN_CANCEL.has(detail.status)) && (
                  <div className="space-y-3 border-t border-stone-100 pt-4">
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
                      placeholder="Catatan opsional, mis. Bukti transfer valid, masuk antrian produksi..."
                    />

                    {updateError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                        <span>{updateError}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-2">
                        {NEXT_STATUS[detail.status] && (
                          <Button
                            size="sm"
                            disabled={updatingOrderId === detail.id}
                            onClick={() =>
                              handleStatusUpdate(detail.id, NEXT_STATUS[detail.status], statusNote)
                            }
                          >
                            {updatingOrderId === detail.id && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            <span>Ubah ke {NEXT_STATUS[detail.status].replaceAll('_', ' ')}</span>
                          </Button>
                        )}
                        {CAN_CANCEL.has(detail.status) && (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={updatingOrderId === detail.id}
                            onClick={() =>
                              handleStatusUpdate(detail.id, 'DIBATALKAN', statusNote)
                            }
                          >
                            Batalkan Pesanan
                          </Button>
                        )}
                      </div>
                      <Button size="sm" variant="outline" onClick={closeModal}>
                        Tutup
                      </Button>
                    </div>
                  </div>
                )}

                {!NEXT_STATUS[detail.status] && !CAN_CANCEL.has(detail.status) && (
                  <div className="flex justify-end border-t border-stone-100 pt-3">
                    <Button size="sm" variant="outline" onClick={closeModal}>
                      Tutup
                    </Button>
                  </div>
                )}
              </>
            ) : null}
          </Card>
        </div>
      )}
    </div>
  );
}
