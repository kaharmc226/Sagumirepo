import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Minus, Plus, ShoppingBag } from 'lucide-react';
import { api, formatRupiah } from '../lib/api';
import { MOCK_PRODUCTS } from '../lib/mockData';
import { useCart } from '../lib/CartContext';
import { Button, Card, Loader } from '../components/ui';

export default function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const { addItem } = useCart();

  useEffect(() => {
    let active = true;
    api
      .get(`/products/${slug}`)
      .then((res) => active && setProduct(res.data?.data))
      .catch(() => {
        if (!active) return;
        setProduct(MOCK_PRODUCTS.find((p) => p.slug === slug) || null);
      })
      .finally(() => active && setLoading(false));

    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) return <Loader text="Memuat detail produk..." />;

  if (!product) {
    return (
      <Card className="p-8 text-center">
        <p className="text-stone-600">Produk tidak ditemukan.</p>
        <Link to="/" className="mt-3 inline-block text-sm font-medium text-sagumi-700 underline">
          Kembali ke Katalog
        </Link>
      </Card>
    );
  }

  function handleBuyNow() {
    addItem(product, qty);
    navigate('/checkout');
  }

  return (
    <div className="space-y-4">
      <Link
        to="/"
        className="inline-flex min-h-[44px] items-center gap-1.5 py-2 text-sm text-stone-600 hover:text-stone-900"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Kembali ke Katalog</span>
      </Link>

      <Card className="grid gap-6 overflow-hidden p-4 sm:p-6 md:grid-cols-2">
        <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-sagumi-100 to-sagumi-200/70 text-center text-sagumi-800">
          {product.image_url ? (
            <img src={product.image_url} alt={product.name} className="h-full w-full object-cover" />
          ) : (
            <span className="p-4 text-base font-semibold">{product.name}</span>
          )}
        </div>

        <div className="flex flex-col justify-between space-y-4">
          {(() => {
            const hasNumericStock = typeof product.stock === 'number';
            const isOutOfStock = !product.is_available || (hasNumericStock && product.stock <= 0);
            const isLowStock = !isOutOfStock && hasNumericStock && product.stock <= 5;
            const maxStock = hasNumericStock ? Math.max(1, product.stock) : 1000;

            return (
              <>
                <div>
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      isOutOfStock
                        ? 'bg-red-100 text-red-800'
                        : isLowStock
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {isOutOfStock
                      ? hasNumericStock
                        ? 'Habis'
                        : 'Tidak Tersedia'
                      : hasNumericStock
                        ? `Tersedia (${product.stock} pcs)`
                        : 'Tersedia'}
                  </span>
                  <h1 className="mt-2 text-2xl font-bold text-stone-900">{product.name}</h1>
                  <p className="mt-2 text-2xl font-bold text-sagumi-700">{formatRupiah(product.price)}</p>
                  <p className="mt-4 text-sm leading-relaxed text-stone-600">{product.description}</p>
                </div>

                <div className="space-y-3 border-t border-stone-100 pt-4">
                  <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 rounded-xl bg-stone-50 px-3.5 py-3">
                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-stone-600">Jumlah</span>
                      <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isOutOfStock || qty <= 1}
                        aria-label="Kurangi jumlah"
                        onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={maxStock}
                        disabled={isOutOfStock}
                        value={qty}
                        onChange={(e) => {
                          const raw = Math.max(1, Number(e.target.value) || 1);
                          setQty(maxStock ? Math.min(raw, maxStock) : raw);
                        }}
                        className="h-10 w-16 rounded-lg border border-stone-300 px-2 text-center text-base font-medium tabular-nums disabled:bg-stone-100 disabled:text-stone-400 sm:text-sm"
                      />
                      <button
                        type="button"
                        disabled={isOutOfStock || (maxStock && qty >= maxStock)}
                        aria-label="Tambah jumlah"
                        onClick={() =>
                          setQty((prev) => (maxStock ? Math.min(maxStock, prev + 1) : prev + 1))
                        }
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="block text-xs font-medium text-stone-600">Subtotal</span>
                      <strong className="mt-1.5 block text-xl font-bold leading-10 tabular-nums text-sagumi-700">
                        {formatRupiah(product.price * qty)}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <Button
                      disabled={isOutOfStock}
                      onClick={() => addItem(product, qty)}
                      className="w-full sm:flex-1"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{isOutOfStock ? 'Stok Habis' : 'Tambah ke Keranjang'}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={isOutOfStock}
                      onClick={handleBuyNow}
                      className="w-full sm:flex-1"
                    >
                      <ShoppingBag className="h-4 w-4" />
                      <span>Pesan Sekarang</span>
                    </Button>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      </Card>
    </div>
  );
}
