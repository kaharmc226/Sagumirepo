import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, Menu, Search, Store, X } from 'lucide-react';

const itemClass = ({ isActive }) =>
  `flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
    isActive ? 'bg-sagumi-50 text-sagumi-900' : 'text-stone-700 hover:bg-stone-100'
  }`;

/**
 * Mobile hamburger menu for the storefront navbar: Katalog, Lacak Pesanan, and Portal Owner.
 */
export default function CustomerMenu() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-2 w-56 rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl"
        >
          <NavLink role="menuitem" to="/" end onClick={() => setOpen(false)} className={itemClass}>
            <Store className="h-4 w-4 text-sagumi-600" />
            <span>Katalog</span>
          </NavLink>

          <NavLink role="menuitem" to="/track" onClick={() => setOpen(false)} className={itemClass}>
            <Search className="h-4 w-4 text-sagumi-600" />
            <span>Lacak Pesanan</span>
          </NavLink>

          <div className="my-1 border-t border-stone-100" />

          <NavLink role="menuitem" to="/admin" onClick={() => setOpen(false)} className={itemClass}>
            <LayoutDashboard className="h-4 w-4 text-stone-500" />
            <span>Portal Owner</span>
          </NavLink>
        </div>
      )}
    </div>
  );
}
