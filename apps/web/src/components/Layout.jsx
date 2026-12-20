import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ExternalLink, LayoutDashboard, Search, ShoppingBag, Store } from 'lucide-react';
import { getOwnerToken } from '../lib/auth';
import { useCart } from '../lib/CartContext';
import { Toast } from './ui';
import ChatWidget from './ChatWidget';
import CustomerMenu from './CustomerMenu';
import OwnerMenu from './OwnerMenu';

export default function Layout() {
  const { totalItems, toast } = useCart();
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isOwnerSignedIn = isAdminRoute && Boolean(getOwnerToken());

  const navClass = ({ isActive }) =>
    `inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
      isActive ? 'bg-sagumi-100 text-sagumi-900' : 'text-stone-600 hover:bg-stone-100'
    }`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <Link
              to={isAdminRoute ? '/admin' : '/'}
              className="flex items-center gap-2 font-bold text-sagumi-800"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sagumi-600 text-white shadow-sm">
                S
              </span>
              <span className="text-lg tracking-tight">Sagumi</span>
            </Link>
            {isAdminRoute && (
              <span className="rounded-full bg-sagumi-100 px-2 py-0.5 text-xs font-medium text-sagumi-800">
                Owner
              </span>
            )}
          </div>

          {isOwnerSignedIn ? (
            <OwnerMenu />
          ) : isAdminRoute ? (
            <Link
              to="/"
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 sm:min-h-[36px]"
            >
              <Store className="h-3.5 w-3.5 text-sagumi-600" />
              <span>Lihat Toko</span>
              <ExternalLink className="h-3 w-3 text-stone-400" />
            </Link>
          ) : (
            <>
              <div className="flex items-center gap-2 sm:hidden">
                <NavLink
                  to="/checkout"
                  aria-label={totalItems > 0 ? `Keranjang (${totalItems} item)` : 'Keranjang'}
                  className={({ isActive }) =>
                    `relative inline-flex h-11 w-11 items-center justify-center rounded-lg border transition-colors ${
                      isActive
                        ? 'border-sagumi-200 bg-sagumi-100 text-sagumi-900'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`
                  }
                >
                  <ShoppingBag className="h-5 w-5" />
                  {totalItems > 0 && (
                    <span className="absolute -right-1 -top-1 inline-flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-sagumi-600 px-1 text-[10px] font-bold leading-none text-white shadow-sm">
                      {totalItems > 99 ? '99+' : totalItems}
                    </span>
                  )}
                </NavLink>
                <CustomerMenu />
              </div>

              <nav className="hidden items-center gap-2 sm:flex">
                <NavLink to="/" end className={navClass}>
                  <Store className="h-4 w-4" />
                  <span>Katalog</span>
                </NavLink>
                <NavLink to="/track" className={navClass}>
                  <Search className="h-4 w-4" />
                  <span>Lacak Pesanan</span>
                </NavLink>
                <NavLink to="/checkout" aria-label="Keranjang" className={navClass}>
                  <ShoppingBag className="h-4 w-4" />
                  <span>Keranjang</span>
                  {totalItems > 0 && (
                    <span className="rounded-full bg-sagumi-600 px-1.5 py-0.5 text-xs text-white">
                      {totalItems}
                    </span>
                  )}
                </NavLink>
                <NavLink to="/admin" aria-label="Dashboard Owner" className={navClass}>
                  <LayoutDashboard className="h-4 w-4" />
                  <span>Owner</span>
                </NavLink>
              </nav>
            </>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:py-8">
        <Outlet />
      </main>

      <footer
        className={`border-t border-stone-200 bg-white px-4 pt-6 text-center text-xs text-stone-600 ${
          !isAdminRoute ? 'pb-24 sm:pb-6' : 'pb-6'
        }`}
      >
        Sagumi — Cemilan &amp; Oleh-Oleh Sagu Khas Kendari · Capstone{' '}
        <span className="whitespace-nowrap">A26-CS277</span>
      </footer>

      <Toast message={toast} />
      {!isAdminRoute && <ChatWidget />}
    </div>
  );
}
