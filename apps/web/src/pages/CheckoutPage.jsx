import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCopy,
  Copy,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCart } from '../lib/CartContext';
import { formatRupiah, parseApiError, createOrder, uploadPaymentProof } from '../lib/api';
import { buildOrderPayload, validateCheckoutForm } from '../lib/checkoutValidation';
import { saveRecentOrder } from '../lib/recentOrders';
import { buildCustomerOrderSummaryText } from '../lib/whatsapp';
import { Button, Card, Input, Textarea } from '../components/ui';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_BYTES = 4 * 1024 * 1024;

export default function CheckoutPage() {
  const { items, subtotal, updateQty, clearCart, showToast } = useCart();
  const [form, setForm] = useState({
    customer_name: '',
    customer_phone: '',
    address: '',
    notes: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [fileError, setFileError] = useState('');
  const [uploadStatus, setUploadStatus] = useState('idle'); // 'idle' | 'uploading' | 'uploaded' | 'error'
  const [paymentProofPath, setPaymentProofPath] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState(null);
  const uploadSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function updateField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (submitError) setSubmitError('');
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  }

  async function performUpload(selectedFile) {
    const seq = ++uploadSeqRef.current;
    setUploadStatus('uploading');
    setFileError('');
    setPaymentProofPath('');
    setFieldErrors((prev) => {
      if (!prev.payment_proof_url) return prev;
      const next = { ...prev };
      delete next.payment_proof_url;
      return next;
    });

    try {
      const result = await uploadPaymentProof(selectedFile);
      if (seq !== uploadSeqRef.current) return;
      setPaymentProofPath(result.file_path);
      setUploadStatus('uploaded');
      showToast('Bukti transfer berhasil diunggah');
    } catch (err) {
      if (seq !== uploadSeqRef.current) return;
      const parsed = parseApiError(err);
      setFileError(parsed.message);
      setUploadStatus('error');
    }
  }

  function handleFileChange(e) {
    const selected = e.target.files?.[0];
    e.target.value = '';
    setFileError('');
    if (!selected) return;

    if (!ALLOWED_TYPES.includes(selected.type)) {
      setFileError('Format file harus JPG, PNG, atau WebP.');
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      setFileError('Ukuran file maksimal 4 MB.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    performUpload(selected);
  }

  function handleRemoveFile() {
    uploadSeqRef.current += 1;
    setFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setPaymentProofPath('');
    setFileError('');
    setUploadStatus('idle');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    if (uploadStatus === 'uploading') {
      setFileError('Tunggu proses unggah bukti transfer selesai.');
      return;
    }

    const { isValid, errors } = validateCheckoutForm({
      form,
      items,
      paymentProofUrl: paymentProofPath,
      requirePaymentProof: true,
    });

    if (!isValid) {
      setFieldErrors(errors);
      setSubmitError('');
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');
    setFieldErrors({});

    try {
      const payload = buildOrderPayload({
        form,
        items,
        paymentProofUrl: paymentProofPath,
      });
      const orderSnapshot = {
        customer_name: form.customer_name.trim(),
        address: form.address.trim(),
        notes: form.notes.trim(),
        items: items.map((item) => ({
          product_name: item.name,
          qty: item.qty,
          line_total: item.price * item.qty,
        })),
      };
      const created = await createOrder(payload);
      saveRecentOrder(created?.reference_code);
      setSubmittedOrder({
        ...created,
        ...orderSnapshot,
      });
      clearCart();
      showToast('Pesanan berhasil dibuat');
    } catch (err) {
      const parsed = parseApiError(err);
      setSubmitError(parsed.message);
      if (Object.keys(parsed.fieldErrors).length > 0) {
        setFieldErrors(parsed.fieldErrors);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function copyReference() {
    if (!submittedOrder?.reference_code) return;
    try {
      await navigator.clipboard.writeText(submittedOrder.reference_code);
      showToast('Kode referensi disalin');
    } catch {
      showToast('Gagal menyalin otomatis, silakan salin manual.');
    }
  }

  async function copyOrderSummary() {
    if (!submittedOrder) return;
    try {
      await navigator.clipboard.writeText(buildCustomerOrderSummaryText(submittedOrder));
      showToast('Ringkasan pesanan disalin');
    } catch {
      showToast('Gagal menyalin otomatis, silakan salin manual.');
    }
  }

  if (submittedOrder) {
    const statusLabel = (submittedOrder.status || 'MENUNGGU_KONFIRMASI').replaceAll('_', ' ');
    return (
      <Card className="mx-auto max-w-lg p-6 sm:p-8 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
        <h1 className="mt-3 text-xl font-bold">Pesanan Diterima</h1>
        <p className="mt-1 text-sm text-stone-600">
          Simpan ID Referensi berikut untuk melacak status pesanan Anda di antrian FIFO Sagumi:
        </p>
        <div className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-sagumi-50 px-4 py-3">
          <span className="break-all font-mono text-base font-bold text-sagumi-800 sm:text-lg">
            {submittedOrder.reference_code}
          </span>
          <button
            type="button"
            onClick={copyReference}
            aria-label="Salin kode"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sagumi-700 hover:bg-sagumi-100"
          >
            <Copy className="h-4 w-4" />
          </button>
        </div>

        {Array.isArray(submittedOrder.items) && submittedOrder.items.length > 0 && (
          <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-left text-xs text-stone-700">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-semibold text-stone-900">Ringkasan Pesanan</span>
              <button
                type="button"
                onClick={copyOrderSummary}
                className="inline-flex min-h-[36px] items-center gap-1 px-1.5 text-xs font-medium text-sagumi-700 hover:underline"
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                <span>Salin Rincian</span>
              </button>
            </div>
            <ul className="space-y-1">
              {submittedOrder.items.map((item, idx) => (
                <li key={`${item.product_name}-${idx}`} className="flex justify-between gap-2">
                  <span>
                    {item.product_name} × {item.qty}
                  </span>
                  <span className="font-medium text-stone-900">
                    {formatRupiah(item.line_total)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-3 space-y-1 text-xs text-stone-500">
          <p>
            Total pembayaran: <strong className="text-stone-800">{formatRupiah(submittedOrder.total)}</strong>
          </p>
          <p>
            Status awal: <strong>{statusLabel}</strong>
          </p>
        </div>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link to={`/track?code=${encodeURIComponent(submittedOrder.reference_code)}`}>
            <Button className="w-full sm:w-auto">Lacak Pesanan</Button>
          </Link>
          <Link to="/">
            <Button variant="outline" className="w-full sm:w-auto">
              Kembali ke Katalog
            </Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Checkout</h1>
      </div>

      {items.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-stone-600">Keranjang belanja masih kosong.</p>
          <Link to="/" className="mt-3 inline-block text-sm font-medium text-sagumi-700 underline">
            Pilih produk di Katalog
          </Link>
        </Card>
      ) : (
        <form noValidate onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-3">
          <Card className="space-y-4 p-5 lg:col-span-2">
            <h2 className="font-semibold text-stone-900">Data Pemesan</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                id="customer-name"
                name="customer_name"
                autoComplete="name"
                label="Nama Lengkap"
                required
                placeholder="Budi Santoso"
                value={form.customer_name}
                error={fieldErrors.customer_name}
                onChange={(e) => updateField('customer_name', e.target.value)}
              />
              <Input
                id="customer-phone"
                name="customer_phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                label="Nomor WhatsApp / HP"
                required
                placeholder="081234567890"
                value={form.customer_phone}
                error={fieldErrors.customer_phone}
                onChange={(e) => updateField('customer_phone', e.target.value)}
              />
            </div>
            <Textarea
              id="customer-address"
              name="address"
              autoComplete="street-address"
              label="Alamat Pengiriman"
              required
              rows={2}
              placeholder="Jl. Ahmad Yani No. 10, Kendari"
              value={form.address}
              error={fieldErrors.address}
              onChange={(e) => updateField('address', e.target.value)}
            />
            <Input
              id="order-notes"
              name="notes"
              label="Catatan (opsional)"
              placeholder="Tolong dibungkus rapi untuk oleh-oleh"
              value={form.notes}
              error={fieldErrors.notes}
              onChange={(e) => updateField('notes', e.target.value)}
            />

            <div className="space-y-2 border-t border-stone-100 pt-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="block text-sm font-medium text-stone-700">Bukti Transfer</span>
                  <span className="text-xs text-stone-500">
                    Format JPG, PNG, atau WebP · maks. 4 MB
                  </span>
                </div>
                {file && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleRemoveFile}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus</span>
                  </button>
                )}
              </div>

              <label
                className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-600 ${
                  uploadStatus === 'uploading' || isSubmitting
                    ? 'cursor-wait opacity-80'
                    : 'cursor-pointer hover:bg-stone-100'
                }`}
              >
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Preview bukti transfer"
                    className="max-h-48 rounded-lg border border-stone-200 object-contain"
                  />
                ) : (
                  <>
                    <Upload className="h-5 w-5 text-sagumi-600" />
                    <span>Klik untuk memilih foto bukti transfer</span>
                  </>
                )}
                {file && (
                  <span className="max-w-full truncate text-xs text-stone-600">{file.name}</span>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  disabled={uploadStatus === 'uploading' || isSubmitting}
                  onChange={handleFileChange}
                />
              </label>

              {uploadStatus === 'uploading' && (
                <p className="inline-flex items-center gap-1.5 text-xs text-stone-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sagumi-600" />
                  <span>Mengunggah bukti transfer...</span>
                </p>
              )}

              {uploadStatus === 'uploaded' && (
                <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Bukti transfer terunggah</span>
                </p>
              )}

              {uploadStatus === 'error' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <span>{fileError || 'Gagal mengunggah bukti transfer.'}</span>
                  {file && (
                    <button
                      type="button"
                      onClick={() => performUpload(file)}
                      className="inline-flex items-center gap-1 font-medium underline hover:text-red-900"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Coba Unggah Ulang</span>
                    </button>
                  )}
                </div>
              )}

              {uploadStatus !== 'error' && (fileError || fieldErrors.payment_proof_url) && (
                <p className="text-xs text-red-600">
                  {fileError || fieldErrors.payment_proof_url}
                </p>
              )}
            </div>
          </Card>

          <Card className="flex flex-col justify-between space-y-4 p-5">
            <div className="space-y-3">
              <h2 className="font-semibold text-stone-900">Ringkasan Pesanan</h2>
              {items.map((item) => {
                const maxStock = typeof item.stock === 'number' ? item.stock : 1000;
                const atStockLimit = item.qty >= maxStock;

                return (
                  <div key={item.id} className="flex items-center justify-between gap-2 text-sm">
                    <div>
                      <p className="font-medium text-stone-900">{item.name}</p>
                      <p className="text-xs text-stone-500">
                        {formatRupiah(item.price)}
                        {typeof item.stock === 'number' && (
                          <span className="ml-2 text-stone-400">· Sisa stok: {item.stock}</span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isSubmitting}
                        aria-label={`Kurangi jumlah ${item.name}`}
                        onClick={() => updateQty(item.id, item.qty - 1)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-300 text-sm font-medium hover:bg-stone-100 disabled:opacity-50"
                      >
                        -
                      </button>
                      <span className="min-w-[2rem] text-center text-sm font-medium tabular-nums">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        disabled={isSubmitting || atStockLimit}
                        aria-label={`Tambah jumlah ${item.name}`}
                        onClick={() => updateQty(item.id, item.qty + 1)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-300 text-sm font-medium hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
              {fieldErrors.items && <p className="text-xs text-red-600">{fieldErrors.items}</p>}
            </div>

            <div className="space-y-3 border-t border-stone-200 pt-4">
              <div className="flex justify-between text-sm text-stone-600">
                <span>Subtotal</span>
                <span>{formatRupiah(subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm text-stone-600">
                <span>Ongkir (estimasi)</span>
                <span>Rp0</span>
              </div>
              <div className="flex justify-between border-t border-stone-100 pt-2 font-bold">
                <span>Total</span>
                <span className="text-sagumi-700">{formatRupiah(subtotal)}</span>
              </div>
              {submitError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {submitError}
                </div>
              )}
              <Button
                type="submit"
                className="w-full"
                size="lg"
                disabled={uploadStatus === 'uploading' || isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Mengirim Pesanan...</span>
                  </>
                ) : uploadStatus === 'uploading' ? (
                  'Menunggu Upload...'
                ) : (
                  'Buat Pesanan'
                )}
              </Button>
            </div>
          </Card>
        </form>
      )}
    </div>
  );
}
