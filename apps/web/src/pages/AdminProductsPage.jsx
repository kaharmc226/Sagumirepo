import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Link2,
  Loader2,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createAdminProduct,
  deleteAdminProduct,
  fetchAdminProducts,
  formatRupiah,
  parseApiError,
  updateAdminProduct,
  uploadAdminProductImage,
} from '../lib/api';
import { useCart } from '../lib/CartContext';
import { Button, Card, Input, Loader, Textarea } from '../components/ui';

const LOW_STOCK_THRESHOLD = 5;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE_BYTES = 4 * 1024 * 1024;

const EMPTY_FORM = {
  name: '',
  slug: '',
  price: '',
  stock: '20',
  is_unlimited_stock: false,
  description: '',
  image_url: '',
  is_available: true,
};

function hasNumericStock(product) {
  return typeof product?.stock === 'number';
}

function getProductStatusMeta(product) {
  if (!product.is_available) {
    return {
      label: 'Nonaktif',
      badgeClass: 'border-stone-200 bg-stone-100 text-stone-700',
    };
  }
  if (!hasNumericStock(product)) {
    return {
      label: 'Dibuat Sesuai Pesanan',
      badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    };
  }
  if (product.stock <= 0) {
    return {
      label: 'Habis',
      badgeClass: 'border-red-200 bg-red-50 text-red-700',
    };
  }
  if (product.stock <= LOW_STOCK_THRESHOLD) {
    return {
      label: 'Stok Menipis',
      badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    };
  }
  return {
    label: 'Tersedia',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  };
}

export default function AdminProductsPage() {
  const { showToast } = useCart();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [busyProductId, setBusyProductId] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [savingForm, setSavingForm] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState(false);

  const [imageUploadStatus, setImageUploadStatus] = useState('idle'); // 'idle' | 'uploading' | 'uploaded' | 'error'
  const [imageUploadError, setImageUploadError] = useState('');
  const [selectedImageFile, setSelectedImageFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [showManualUrl, setShowManualUrl] = useState(false);
  const fileInputRef = useRef(null);
  const uploadSeqRef = useRef(0);

  const revokeLocalPreview = useCallback((url) => {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }, []);

  useEffect(() => {
    return () => {
      revokeLocalPreview(localPreviewUrl);
    };
  }, [localPreviewUrl, revokeLocalPreview]);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await fetchAdminProducts();
      setProducts(data);
    } catch (err) {
      setLoadError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const counts = useMemo(() => {
    let lowStock = 0;
    let outOrInactive = 0;
    let available = 0;

    for (const p of products) {
      const numeric = hasNumericStock(p);
      if (!p.is_available || (numeric && p.stock <= 0)) {
        outOrInactive += 1;
      } else {
        available += 1;
        if (numeric && p.stock <= LOW_STOCK_THRESHOLD) {
          lowStock += 1;
        }
      }
    }

    return {
      ALL: products.length,
      LOW_STOCK: lowStock,
      OUT_OR_INACTIVE: outOrInactive,
      AVAILABLE: available,
    };
  }, [products]);

  const filterChips = useMemo(
    () => [
      { key: 'ALL', label: 'Semua', count: counts.ALL },
      { key: 'LOW_STOCK', label: 'Stok Menipis', count: counts.LOW_STOCK, warn: counts.LOW_STOCK > 0 },
      {
        key: 'OUT_OR_INACTIVE',
        label: 'Habis / Off',
        count: counts.OUT_OR_INACTIVE,
        danger: counts.OUT_OR_INACTIVE > 0,
      },
      { key: 'AVAILABLE', label: 'Tersedia', count: counts.AVAILABLE },
    ],
    [counts],
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (q) {
        const matchName = p.name.toLowerCase().includes(q);
        const matchSlug = p.slug.toLowerCase().includes(q);
        if (!matchName && !matchSlug) return false;
      }

      const numeric = hasNumericStock(p);
      if (activeFilter === 'LOW_STOCK') {
        return p.is_available && numeric && p.stock > 0 && p.stock <= LOW_STOCK_THRESHOLD;
      }
      if (activeFilter === 'OUT_OR_INACTIVE') {
        return !p.is_available || (numeric && p.stock <= 0);
      }
      if (activeFilter === 'AVAILABLE') {
        return p.is_available && (!numeric || p.stock > 0);
      }
      return true;
    });
  }, [products, searchQuery, activeFilter]);

  async function handleQuickStockDelta(product, delta) {
    if (!hasNumericStock(product)) return;
    const nextStock = Math.max(0, Number(product.stock || 0) + delta);
    if (nextStock === product.stock || busyProductId) return;

    setBusyProductId(product.id);
    try {
      const updated = await updateAdminProduct(product.id, { stock: nextStock });
      setProducts((prev) => prev.map((item) => (item.id === product.id ? updated : item)));
      showToast(`Stok ${product.name} diperbarui jadi ${updated.stock} pcs`);
    } catch (err) {
      showToast(parseApiError(err).message);
    } finally {
      setBusyProductId(null);
    }
  }

  async function handleToggleAvailability(product) {
    if (busyProductId) return;
    const nextAvailable = !product.is_available;

    setBusyProductId(product.id);
    try {
      const updated = await updateAdminProduct(product.id, { is_available: nextAvailable });
      setProducts((prev) => prev.map((item) => (item.id === product.id ? updated : item)));
      showToast(
        nextAvailable
          ? `${product.name} sekarang tampil di katalog`
          : `${product.name} disembunyikan dari katalog`,
      );
    } catch (err) {
      showToast(parseApiError(err).message);
    } finally {
      setBusyProductId(null);
    }
  }

  function resetImageUploadState() {
    uploadSeqRef.current += 1;
    revokeLocalPreview(localPreviewUrl);
    setLocalPreviewUrl('');
    setSelectedImageFile(null);
    setImageUploadStatus('idle');
    setImageUploadError('');
    setShowManualUrl(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function openAddModal() {
    resetImageUploadState();
    setEditingProduct(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setSubmitError('');
    setConfirmDeleteOpen(false);
    setModalOpen(true);
  }

  function openEditModal(product) {
    resetImageUploadState();
    setEditingProduct(product);
    const unlimited = product.stock === null || product.stock === undefined;
    setForm({
      name: product.name || '',
      slug: product.slug || '',
      price: String(product.price ?? ''),
      stock: unlimited ? '20' : String(product.stock),
      is_unlimited_stock: unlimited,
      description: product.description || '',
      image_url: product.image_url || '',
      is_available: Boolean(product.is_available),
    });
    setFieldErrors({});
    setSubmitError('');
    setConfirmDeleteOpen(false);
    setModalOpen(true);
  }

  function closeModal() {
    if (savingForm || deletingProduct) return;
    resetImageUploadState();
    setModalOpen(false);
    setEditingProduct(null);
    setConfirmDeleteOpen(false);
  }

  async function performImageUpload(file) {
    const seq = ++uploadSeqRef.current;
    setImageUploadStatus('uploading');
    setImageUploadError('');

    try {
      const result = await uploadAdminProductImage(file);
      if (uploadSeqRef.current !== seq) return;
      updateFormField('image_url', result.image_url);
      setImageUploadStatus('uploaded');
    } catch (err) {
      if (uploadSeqRef.current !== seq) return;
      setImageUploadStatus('error');
      setImageUploadError(parseApiError(err).message);
    }
  }

  function handleSelectProductImage(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setImageUploadStatus('error');
      setImageUploadError('Format foto harus JPG, PNG, atau WebP.');
      return;
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setImageUploadStatus('error');
      setImageUploadError('Ukuran foto maksimal 4 MB.');
      return;
    }

    revokeLocalPreview(localPreviewUrl);
    const preview = URL.createObjectURL(file);
    setLocalPreviewUrl(preview);
    setSelectedImageFile(file);
    performImageUpload(file);
  }

  function handleRemoveProductImage() {
    uploadSeqRef.current += 1;
    revokeLocalPreview(localPreviewUrl);
    setLocalPreviewUrl('');
    setSelectedImageFile(null);
    setImageUploadStatus('idle');
    setImageUploadError('');
    updateFormField('image_url', '');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function updateFormField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (submitError) setSubmitError('');
  }

  async function handleSubmitForm(e) {
    e.preventDefault();
    const errors = {};
    const trimmedName = form.name.trim();
    const trimmedSlug = form.slug.trim().toLowerCase();
    const parsedPrice = Number(form.price);
    const parsedStock = Number(form.stock);

    if (trimmedName.length < 2) {
      errors.name = 'Nama produk minimal 2 karakter';
    }
    if (form.price === '' || !Number.isInteger(parsedPrice) || parsedPrice < 0) {
      errors.price = 'Harga harus berupa angka bulat minimal 0';
    }
    if (
      !form.is_unlimited_stock &&
      (form.stock === '' || !Number.isInteger(parsedStock) || parsedStock < 0)
    ) {
      errors.stock = 'Stok harus berupa angka bulat minimal 0';
    }
    if (trimmedSlug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmedSlug)) {
      errors.slug = 'Gunakan huruf kecil, angka, dan tanda hubung (-) saja';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const payload = {
      name: trimmedName,
      price: parsedPrice,
      stock: form.is_unlimited_stock ? null : parsedStock,
      description: form.description.trim(),
      image_url: form.image_url.trim(),
      is_available: Boolean(form.is_available),
    };
    if (trimmedSlug) {
      payload.slug = trimmedSlug;
    }

    setSavingForm(true);
    setSubmitError('');
    try {
      if (editingProduct) {
        const updated = await updateAdminProduct(editingProduct.id, payload);
        setProducts((prev) =>
          prev.map((item) => (item.id === editingProduct.id ? updated : item)),
        );
        showToast(`Produk "${updated.name}" berhasil diperbarui`);
      } else {
        const created = await createAdminProduct(payload);
        setProducts((prev) => [...prev, created]);
        showToast(`Produk "${created.name}" berhasil ditambahkan`);
      }
      setModalOpen(false);
      setEditingProduct(null);
    } catch (err) {
      const parsed = parseApiError(err);
      setSubmitError(parsed.message);
      if (Array.isArray(parsed.details)) {
        const nextFieldErrors = {};
        for (const item of parsed.details) {
          if (item.field) nextFieldErrors[item.field] = item.message;
        }
        setFieldErrors((prev) => ({ ...prev, ...nextFieldErrors }));
      }
    } finally {
      setSavingForm(false);
    }
  }

  async function handleConfirmDelete() {
    if (!editingProduct || deletingProduct) return;
    setDeletingProduct(true);
    setSubmitError('');
    try {
      const result = await deleteAdminProduct(editingProduct.id);
      if (result.action === 'deactivated' && result.product) {
        setProducts((prev) =>
          prev.map((item) => (item.id === editingProduct.id ? result.product : item)),
        );
        showToast(`${editingProduct.name} dinonaktifkan agar riwayat pesanan tetap aman`);
      } else {
        setProducts((prev) => prev.filter((item) => item.id !== editingProduct.id));
        showToast(`Produk "${editingProduct.name}" dihapus permanen`);
      }
      setModalOpen(false);
      setEditingProduct(null);
      setConfirmDeleteOpen(false);
    } catch (err) {
      setSubmitError(parseApiError(err).message);
    } finally {
      setDeletingProduct(false);
    }
  }

  if (loading) {
    return (
      <Card className="p-8">
        <Loader text="Memuat daftar produk & stok..." />
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card className="space-y-4 border-red-200 bg-red-50/70 p-6 text-center">
        <AlertTriangle className="mx-auto h-9 w-9 text-red-600" />
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-red-900">Gagal memuat produk</h2>
          <p className="text-sm text-red-700">{loadError}</p>
        </div>
        <Button size="sm" onClick={loadProducts}>
          <RefreshCw className="h-4 w-4" />
          <span>Muat Ulang</span>
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-bold text-stone-900">Produk &amp; Stok</h1>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            aria-label="Segarkan daftar produk"
            title="Segarkan daftar produk"
            className="h-9 min-h-[36px] w-9 shrink-0 px-0 sm:w-auto sm:px-3"
            onClick={loadProducts}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Segarkan</span>
          </Button>
        </div>
        <p className="text-sm text-stone-600">
          Atur sisa stok, harga jual, dan status tampil varian keripik di katalog.
        </p>
      </div>

      <Card className="space-y-3 p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama produk..."
            className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white pl-9 pr-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-sagumi-500 focus:outline-none focus:ring-2 focus:ring-sagumi-500/20 sm:text-sm"
          />
        </div>

        <div className="relative">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pr-6 sm:pr-0">
            {filterChips.map((chip) => {
              const isSelected = activeFilter === chip.key;
              let pillStyle = 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50';
              let countStyle = 'bg-stone-100 text-stone-700';

              if (isSelected) {
                pillStyle = 'border-sagumi-600 bg-sagumi-600 text-white shadow-sm';
                countStyle = 'bg-white/20 text-white';
              } else if (chip.danger) {
                pillStyle = 'border-red-200 bg-red-50/70 text-red-800 hover:bg-red-100/70';
                countStyle = 'bg-red-100 text-red-800';
              } else if (chip.warn) {
                pillStyle = 'border-amber-200 bg-amber-50/80 text-amber-900 hover:bg-amber-100/70';
                countStyle = 'bg-amber-200/80 text-amber-950';
              }

              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setActiveFilter(chip.key)}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${pillStyle}`}
                >
                  <span>{chip.label}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${countStyle}`}>
                    {chip.count}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-white to-transparent sm:hidden"
          />
        </div>
      </Card>

      {filteredProducts.length === 0 ? (
        <Card className="p-8 text-center">
          <Package className="mx-auto mb-3 h-10 w-10 text-stone-300" />
          <p className="text-sm font-medium text-stone-700">
            Tidak ada produk yang cocok dengan filter ini.
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Coba ubah kata pencarian atau pilih tab filter lain.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredProducts.map((product) => {
            const statusMeta = getProductStatusMeta(product);
            const isBusy = busyProductId === product.id;

            return (
              <Card key={product.id} className="flex flex-col justify-between gap-4 p-4 sm:p-5">
                <div className="flex items-start gap-3.5">
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="h-16 w-16 shrink-0 rounded-xl border border-stone-200 bg-stone-100 object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-sagumi-50 text-sagumi-500">
                      <Package className="h-7 w-7" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h2 className="truncate text-base font-bold text-stone-900">
                        {product.name}
                      </h2>
                      <span
                        className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>

                    <p className="text-sm font-semibold text-sagumi-700">
                      {formatRupiah(product.price)}
                    </p>

                    {product.description && (
                      <p className="line-clamp-2 text-xs text-stone-500">{product.description}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-nowrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                  {hasNumericStock(product) ? (
                    <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
                      <span className="mr-0.5 hidden text-xs font-medium text-stone-500 min-[390px]:inline">
                        Stok:
                      </span>
                      <button
                        type="button"
                        disabled={isBusy || product.stock <= 0}
                        onClick={() => handleQuickStockDelta(product, -1)}
                        aria-label={`Kurangi stok ${product.name}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
                      >
                        <Minus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </button>
                      <span className="min-w-[2.75rem] text-center text-xs font-bold tabular-nums text-stone-900 sm:min-w-[3.25rem] sm:text-sm">
                        {isBusy ? (
                          <Loader2 className="mx-auto h-4 w-4 animate-spin text-sagumi-600" />
                        ) : (
                          `${product.stock} pcs`
                        )}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleQuickStockDelta(product, 1)}
                        aria-label={`Tambah stok ${product.name}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
                      >
                        <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="inline-flex h-8 min-w-0 items-center truncate rounded-lg bg-sky-50 px-2.5 text-xs font-medium text-sky-800 sm:h-9 sm:px-3">
                      <span className="truncate sm:hidden">Sesuai pesanan</span>
                      <span className="hidden truncate sm:inline">Mode: Dibuat sesuai pesanan</span>
                    </div>
                  )}

                  <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleAvailability(product)}
                      className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors disabled:opacity-50 sm:h-9 sm:px-2.5 ${
                        product.is_available
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          : 'border-stone-300 bg-stone-100 text-stone-700 hover:bg-stone-200'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{product.is_available ? 'Tampil' : 'Nonaktif'}</span>
                    </button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => openEditModal(product)}
                      className="h-8 min-h-[32px] shrink-0 px-2.5 py-0 text-xs sm:h-9 sm:min-h-[36px] sm:px-3"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="flex justify-center pt-1">
        <Button type="button" size="md" onClick={openAddModal} className="px-6">
          <Plus className="h-4 w-4" />
          <span>Tambah Produk</span>
        </Button>
      </div>

      {modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-0 sm:items-center sm:p-4"
            onClick={closeModal}
          >
          <div
            className="max-h-[92vh] w-full overflow-y-auto sm:max-w-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <Card className="space-y-4 rounded-b-none rounded-t-2xl p-5 sm:rounded-2xl sm:p-6">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <div>
                  <h2 className="text-lg font-bold text-stone-900">
                    {editingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}
                  </h2>
                  <p className="text-xs text-stone-500">
                    {editingProduct
                      ? 'Perubahan langsung terlihat di katalog pelanggan.'
                      : 'Lengkapi detail varian keripik untuk mulai dijual.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Tutup modal"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {submitError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {submitError}
                </div>
              )}

              <form onSubmit={handleSubmitForm} className="space-y-4">
                <Input
                  id="product-name"
                  label="Nama Produk"
                  required
                  placeholder="Contoh: Biskuit Sagu Cokelat"
                  value={form.name}
                  error={fieldErrors.name}
                  onChange={(e) => updateFormField('name', e.target.value)}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    id="product-price"
                    label="Harga (Rp)"
                    type="number"
                    min={0}
                    step={500}
                    required
                    placeholder="18000"
                    value={form.price}
                    error={fieldErrors.price}
                    onChange={(e) => updateFormField('price', e.target.value)}
                  />
                  <Input
                    id="product-stock"
                    label="Stok Tersedia (pcs)"
                    type="number"
                    min={0}
                    step={1}
                    required={!form.is_unlimited_stock}
                    disabled={form.is_unlimited_stock}
                    placeholder={form.is_unlimited_stock ? 'Tanpa batas stok' : '20'}
                    value={form.is_unlimited_stock ? '' : form.stock}
                    error={form.is_unlimited_stock ? undefined : fieldErrors.stock}
                    onChange={(e) => updateFormField('stock', e.target.value)}
                    className="disabled:bg-stone-100 disabled:text-stone-400"
                  />
                </div>

                <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50/60 px-3.5 py-2.5">
                  <div>
                    <p className="text-sm font-medium text-stone-900">
                      Dibuat sesuai pesanan (tanpa batas stok)
                    </p>
                    <p className="text-xs text-stone-600">
                      Pembeli dapat memesan jumlah besar tanpa dibatasi angka stok; Anda tidak perlu
                      menambah stok secara rutin.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.is_unlimited_stock}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      updateFormField('is_unlimited_stock', checked);
                      if (checked && fieldErrors.stock) {
                        setFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next.stock;
                          return next;
                        });
                      }
                    }}
                    className="h-5 w-5 shrink-0 rounded border-stone-300 text-sagumi-600 focus:ring-sagumi-500"
                  />
                </label>

                <Textarea
                  id="product-description"
                  label="Deskripsi Singkat (opsional)"
                  rows={2}
                  placeholder="Contoh: Biskuit sagu renyah dengan rasa cokelat khas Sagumi..."
                  value={form.description}
                  error={fieldErrors.description}
                  onChange={(e) => updateFormField('description', e.target.value)}
                />

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-stone-700">Foto Produk</span>
                    {(localPreviewUrl || form.image_url) && (
                      <button
                        type="button"
                        disabled={imageUploadStatus === 'uploading' || savingForm}
                        onClick={handleRemoveProductImage}
                        className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Hapus Foto</span>
                      </button>
                    )}
                  </div>

                  <input
                    ref={fileInputRef}
                    id="product-image-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={imageUploadStatus === 'uploading' || savingForm}
                    onChange={handleSelectProductImage}
                    className="hidden"
                  />

                  {localPreviewUrl || form.image_url ? (
                    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-stone-200 bg-stone-50 p-3">
                      <img
                        src={localPreviewUrl || form.image_url}
                        alt={form.name || 'Preview foto produk'}
                        className="h-40 w-40 shrink-0 rounded-xl border border-stone-200 bg-white object-cover"
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-xs text-stone-500">
                          Foto otomatis dipotong rapi (1:1) agar tampil seragam di katalog.
                        </p>
                        <label
                          htmlFor="product-image-file"
                          className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 ${
                            imageUploadStatus === 'uploading' || savingForm
                              ? 'pointer-events-none opacity-50'
                              : ''
                          }`}
                        >
                          <Upload className="h-3.5 w-3.5 text-sagumi-600" />
                          <span>Ganti Foto</span>
                        </label>
                      </div>
                    </div>
                  ) : (
                    <label
                      htmlFor="product-image-file"
                      className={`flex min-h-[140px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-5 text-center transition-colors ${
                        imageUploadStatus === 'uploading' || savingForm
                          ? 'cursor-wait opacity-75'
                          : 'cursor-pointer hover:border-sagumi-400 hover:bg-sagumi-50/40'
                      }`}
                    >
                      <Upload className="h-6 w-6 text-sagumi-600" />
                      <span className="text-sm font-medium text-stone-700">
                        Klik atau ketuk untuk pilih foto produk
                      </span>
                      <span className="text-xs text-stone-500">
                        JPG, PNG, atau WebP (maks. 4 MB) — ukuran otomatis dirapikan 1:1
                      </span>
                    </label>
                  )}

                  {imageUploadStatus === 'uploading' && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-sagumi-600" />
                      <span>Mengunggah & merapikan ukuran foto...</span>
                    </p>
                  )}

                  {imageUploadStatus === 'uploaded' && (
                    <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Foto siap digunakan (otomatis 1:1)</span>
                    </p>
                  )}

                  {imageUploadStatus === 'error' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      <span>{imageUploadError || 'Gagal mengunggah foto produk.'}</span>
                      {selectedImageFile && (
                        <button
                          type="button"
                          onClick={() => performImageUpload(selectedImageFile)}
                          className="inline-flex items-center gap-1 font-semibold underline hover:text-red-900"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Coba Unggah Ulang</span>
                        </button>
                      )}
                    </div>
                  )}

                  {fieldErrors.image_url && (
                    <p className="text-xs text-red-600">{fieldErrors.image_url}</p>
                  )}

                  <div>
                    <button
                      type="button"
                      onClick={() => setShowManualUrl((prev) => !prev)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 py-2 text-xs font-medium text-stone-600 hover:text-stone-800"
                    >
                      <Link2 className="h-3 w-3" />
                      <span>
                        {showManualUrl ? 'Sembunyikan tautan URL manual' : 'Gunakan tautan URL manual'}
                      </span>
                    </button>
                    {showManualUrl && (
                      <div className="mt-2">
                        <Input
                          id="product-image"
                          label="Tautan Foto Produk (opsional)"
                          placeholder="https://... atau /images/keripik.jpg"
                          value={form.image_url}
                          error={fieldErrors.image_url}
                          onChange={(e) => {
                            revokeLocalPreview(localPreviewUrl);
                            setLocalPreviewUrl('');
                            setSelectedImageFile(null);
                            setImageUploadStatus('idle');
                            updateFormField('image_url', e.target.value);
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <Input
                    id="product-slug"
                    label="Tautan Katalog / Slug (opsional)"
                    placeholder="otomatis dari nama produk"
                    value={form.slug}
                    error={fieldErrors.slug}
                    onChange={(e) => updateFormField('slug', e.target.value)}
                  />
                  <p className="text-xs text-stone-400">
                    Kosongkan saja jika ingin dibuat otomatis dari nama produk.
                  </p>
                </div>

                <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5">
                  <div>
                    <p className="text-sm font-medium text-stone-800">Tampilkan di Katalog</p>
                    <p className="text-xs text-stone-500">
                      Jika dimatikan, produk berstatus Nonaktif dan tidak bisa dipesan.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.is_available}
                    onChange={(e) => updateFormField('is_available', e.target.checked)}
                    className="h-5 w-5 rounded border-stone-300 text-sagumi-600 focus:ring-sagumi-500"
                  />
                </label>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-100 pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={closeModal}
                    disabled={savingForm || deletingProduct}
                    className="min-h-[42px]"
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={savingForm || deletingProduct || imageUploadStatus === 'uploading'}
                    className="min-h-[42px]"
                  >
                    {savingForm ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Menyimpan...</span>
                      </>
                    ) : editingProduct ? (
                      <span>Simpan Perubahan</span>
                    ) : (
                      <span>Tambah Produk</span>
                    )}
                  </Button>
                </div>
              </form>

              {editingProduct && (
                <div className="border-t border-stone-200 pt-4">
                  {!confirmDeleteOpen ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(true)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-red-600 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus / Nonaktifkan Produk</span>
                    </button>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-3.5">
                      <p className="text-xs leading-relaxed text-red-900">
                        Jika produk ini pernah dipesan pelanggan, produk akan{' '}
                        <strong>dinonaktifkan dan stok diatur ke 0</strong> agar catatan pesanan
                        tetap aman. Jika belum pernah dipesan, produk akan dihapus permanen.
                      </p>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={deletingProduct}
                          onClick={() => setConfirmDeleteOpen(false)}
                          className="min-h-[40px]"
                        >
                          Batal
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={deletingProduct}
                          onClick={handleConfirmDelete}
                          className="min-h-[40px] bg-red-600 text-white hover:bg-red-700"
                        >
                          {deletingProduct ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>Memproses...</span>
                            </>
                          ) : (
                            <span>Ya, Lanjutkan</span>
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>
        </div>,
          document.body,
        )}
    </div>
  );
}

