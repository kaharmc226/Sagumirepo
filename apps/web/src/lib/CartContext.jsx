import { createContext, useContext, useState } from 'react';

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [toast, setToast] = useState(null);

  function showToast(message) {
    setToast(message);
    window.clearTimeout(window.__sagumiToastTimer);
    window.__sagumiToastTimer = window.setTimeout(() => setToast(null), 2400);
  }

  function addItem(product, qty = 1) {
    if (!product.is_available || (typeof product.stock === 'number' && product.stock <= 0)) {
      showToast(`Maaf, stok ${product.name} sedang habis`);
      return;
    }

    const maxStock = typeof product.stock === 'number' ? product.stock : Infinity;
    const existing = items.find((i) => i.id === product.id);
    const currentQty = existing ? existing.qty : 0;
    const targetQty = Math.min(currentQty + qty, maxStock);

    if (targetQty <= currentQty) {
      showToast(`Maksimal stok ${product.name} (${maxStock} pcs) sudah di keranjang`);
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
      showToast(`Ditambahkan ${addedQty}x ${product.name} (maks. sisa stok ${maxStock})`);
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
    const maxStock = typeof target?.stock === 'number' ? target.stock : Infinity;
    if (maxStock <= 0) {
      setItems((prev) => prev.filter((i) => i.id !== id));
      return;
    }

    const clampedQty = Math.min(qty, maxStock);
    if (qty > maxStock) {
      showToast(`Stok ${target.name} hanya tersisa ${maxStock} pcs`);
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
