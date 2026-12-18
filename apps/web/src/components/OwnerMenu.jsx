import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HelpCircle, LogOut, Menu, Store, X } from 'lucide-react';
import { getOwnerUser } from '../lib/auth';
import { useCart } from '../lib/CartContext';
import { logoutOwnerSession } from '../lib/ownerLogout';
import OwnerGuideModal from './OwnerGuideModal';

const itemClass =
  'flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-stone-700 hover:bg-stone-100';

/**
 * Hamburger menu for the Owner header: Panduan, Kembali ke Toko, and Keluar.
 */
export default function OwnerMenu() {
  const navigate = useNavigate();
  const { showToast } = useCart();
  const [open, setOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const containerRef = useRef(null);
  const owner = getOwnerUser();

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

  async function handleLogout() {
    setOpen(false);
    await logoutOwnerSession();
    showToast('Berhasil keluar dari akun Owner');
    navigate('/admin/login', { replace: true });
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? 'Tutup menu Owner' : 'Buka menu Owner'}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl"
        >
          {owner?.email && (
            <div className="mb-1 border-b border-stone-100 px-3 pb-2.5 pt-1.5">
              <p className="text-xs text-stone-500">Masuk sebagai</p>
              <p className="break-all text-sm font-semibold text-stone-900">{owner.email}</p>
            </div>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setGuideOpen(true);
            }}
            className={itemClass}
          >
            <HelpCircle className="h-4 w-4 text-sagumi-600" />
            <span>Panduan</span>
          </button>

          <Link role="menuitem" to="/" onClick={() => setOpen(false)} className={itemClass}>
            <Store className="h-4 w-4 text-sagumi-600" />
            <span>Kembali ke Toko</span>
          </Link>

          <div className="my-1 border-t border-stone-100" />

          <button
            type="button"
            role="menuitem"
            onClick={handleLogout}
            className={`${itemClass} text-red-700 hover:bg-red-50`}
          >
            <LogOut className="h-4 w-4" />
            <span>Keluar</span>
          </button>
        </div>
      )}

      <OwnerGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
