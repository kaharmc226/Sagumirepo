import { createContext, useContext, useState } from 'react';

const CartContext = createContext(null);
const MAX_UNLIMITED_ORDER_QTY = 1000;

export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [toast, setToast] = useState(null);

  function showToast(message) {
    setToast(message);
    window.clearTimeout(window.__sagumiToastTimer);
    window.__sagumiToastTimer = window.setTimeout(() => setToast(null), 2400);
  }

  function addItem(product, qty = 1) {
    const hasNumericStock = typeof product.stock === 'number';
    if (!product.is_available || (hasNumericStock && product.stock <= 0)) {
      showToast(`Maaf, stok ${product.name} sedang habis`);
      return;
    }

    const maxStock = hasNumericStock ? product.stock : MAX_UNLIMITED_ORDER_QTY;
    const existing = items.find((i) => i.id === product.id);
    const currentQty = existing ? existing.qty : 0;
    const targetQty = Math.min(currentQty + qty, maxStock);

    if (targetQty <= currentQty) {
      showToast(
        hasNumericStock
          ? `Maksimal stok ${product.name} (${maxStock} pcs) sudah di keranjang`
          : `Maksimal pemesanan ${MAX_UNLIMITED_ORDER_QTY} pcs per produk`,
      );
      return;
    }

    const addedQty = targetQty - currentQty;
    setItems((prev) => {
      const found = prev.find((i) => i.id === product.id);
      if (found) {
        return prev.map((i) =>
          i.id === product.id ? { ...i, ...product, qty: Math.min(i.qty + qty, maxStock) } : i,
        );
      }
      return [...prev, { ...product, qty: addedQty }];
    });

    if (currentQty + qty > maxStock) {
      showToast(
        hasNumericStock
          ? `Ditambahkan ${addedQty}x ${product.name} (maks. sisa stok ${maxStock})`
          : `Ditambahkan ${addedQty}x ${product.name} (maks. ${MAX_UNLIMITED_ORDER_QTY} pcs per produk)`,
      );
    } else {
      showToast(`${addedQty}x ${product.name} ditambahkan ke keranjang`);
    }
  }

  function updateQty(id, qty) {
    if (qty <= 0) {
      setItems((prev) => prev.filter((i) => i.id !== id));
      return;
    }

    const target = items.find((i) => i.id === id);
    const hasNumericStock = typeof target?.stock === 'number';
    const maxStock = hasNumericStock ? target.stock : MAX_UNLIMITED_ORDER_QTY;
    if (maxStock <= 0) {
      setItems((prev) => prev.filter((i) => i.id !== id));
      return;
    }

    const clampedQty = Math.min(qty, maxStock);
    if (qty > maxStock) {
      showToast(
        hasNumericStock
          ? `Stok ${target.name} hanya tersisa ${maxStock} pcs`
          : `Maksimal pemesanan ${MAX_UNLIMITED_ORDER_QTY} pcs per produk`,
      );
    }
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, qty: clampedQty } : i)));
  }

  function clearCart() {
    setItems([]);
  }

  const totalItems = items.reduce((sum, i) => sum + i.qty, 0);
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);

  return (
    <CartContext.Provider
      value={{ items, addItem, updateQty, clearCart, totalItems, subtotal, toast, showToast }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
