import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Sparkles } from 'lucide-react';
import { api, formatRupiah } from '../lib/api';
import { MOCK_PRODUCTS } from '../lib/mockData';
import { useCart } from '../lib/CartContext';
import { Button, Card, Loader } from '../components/ui';

export default function CatalogPage() {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [usingMock, setUsingMock] = useState(false);
  const { items, addItem } = useCart();

  useEffect(() => {
    let active = true;
    api
      .get('/products')
      .then((res) => {
        if (!active) return;
        setProducts(res.data?.data || []);
        setUsingMock(false);
      })
      .catch(() => {
        if (!active) return;
        setProducts(MOCK_PRODUCTS);
        setUsingMock(true);
      })
      .finally(() => active && setLoading(false));

    return () => {
      active = false;
    };
  }, []);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q),
    );
  }, [products, search]);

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
      </section>

      {usingMock && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          API belum aktif — menampilkan katalog mockup lokal. Jalankan{' '}
          <code className="font-mono font-semibold">npm run dev:api</code> untuk memuat data Supabase live.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-stone-900">Katalog Produk</h2>
          <p className="text-xs text-stone-600">
            {usingMock ? 'Mode demo' : 'Stok & harga terbaru'} · {filteredProducts.length} produk
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari keripik, bagea, brownies..."
            className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white py-2 pl-9 pr-3 text-base focus:border-sagumi-500 focus:outline-none focus:ring-2 focus:ring-sagumi-200 sm:text-sm"
          />
        </div>
      </div>

      {loading ? (
        <Loader text="Memuat katalog produk..." />
      ) : filteredProducts.length === 0 ? (
        <Card className="p-8 text-center text-sm text-stone-500">
          Tidak ada produk yang cocok dengan pencarian &ldquo;{search}&rdquo;.
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProducts.map((product) => {
            const hasNumericStock = typeof product.stock === 'number';
            const isOutOfStock = !product.is_available || (hasNumericStock && product.stock <= 0);
            const inCartQty = items.find((i) => i.id === product.id)?.qty || 0;
            const reachedCartLimit = hasNumericStock && inCartQty >= product.stock;

            return (
              <Card
                key={product.id}
                className="flex flex-col overflow-hidden transition-shadow hover:shadow-md"
              >
                <Link
                  to={`/products/${product.slug}`}
                  className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-gradient-to-br from-sagumi-100 to-sagumi-200/70 text-center text-sagumi-800 sm:aspect-square"
                >
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className={`h-full w-full object-cover ${isOutOfStock ? 'opacity-60 grayscale-[30%]' : ''}`}
                    />
                  ) : (
                    <span className={`px-4 text-sm font-semibold ${isOutOfStock ? 'opacity-60' : ''}`}>
                      {product.name}
                    </span>
                  )}
                  {isOutOfStock && (
                    <span className="absolute right-3 top-3 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700 shadow-sm">
                      Habis
                    </span>
                  )}
                </Link>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/products/${product.slug}`}
                      className="text-base font-semibold text-stone-900 hover:text-sagumi-700"
                    >
                      {product.name}
                    </Link>
                    {!isOutOfStock && hasNumericStock && product.stock <= 5 && (
                      <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                        Sisa {product.stock}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 flex-1 text-sm text-stone-500">
                    {product.description}
                  </p>

                  <div className="mt-4 flex items-center justify-between gap-2">
                    <div>
                      <span className="block text-base font-bold text-sagumi-700">
                        {formatRupiah(product.price)}
                      </span>
                      {hasNumericStock ? (
                        <span
                          className={`text-xs ${
                            isOutOfStock ? 'font-medium text-red-600' : 'text-stone-400'
                          }`}
                        >
                          {isOutOfStock ? 'Stok habis' : `Stok: ${product.stock}`}
                        </span>
                      ) : (
                        isOutOfStock && (
                          <span className="text-xs font-medium text-red-600">Tidak tersedia</span>
                        )
                      )}
                    </div>
                    <Button
                      size="sm"
                      disabled={isOutOfStock || reachedCartLimit}
                      onClick={() => addItem(product, 1)}
                    >
                      {!isOutOfStock && !reachedCartLimit && <Plus className="h-4 w-4" />}
                      <span>
                        {isOutOfStock ? 'Habis' : reachedCartLimit ? 'Maks. Stok' : 'Tambah'}
                      </span>
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
