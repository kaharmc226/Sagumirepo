import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BarChart3,
  ClipboardList,
  HelpCircle,
  LogOut,
  Package,
  RefreshCw,
} from 'lucide-react';
import { fetchOwnerMe, parseApiError } from '../lib/api';
import {
  OWNER_TOKEN_KEY,
  OWNER_UNAUTHORIZED_EVENT,
  clearOwnerSession,
  getOwnerToken,
  getOwnerUser,
  setOwnerSession,
} from '../lib/auth';
import { useCart } from '../lib/CartContext';
import { unsubscribeDeviceFromPush } from '../lib/pushNotifications';
import OwnerGuideModal from './OwnerGuideModal';
import OwnerPushControl from './OwnerPushControl';
import { Button, Card, Loader } from './ui';

export default function AdminLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useCart();

  const token = getOwnerToken();
  const [status, setStatus] = useState('checking'); // 'checking' | 'authenticated' | 'error'
  const [verifyError, setVerifyError] = useState('');
  const [owner, setOwner] = useState(() => getOwnerUser());
  const [guideOpen, setGuideOpen] = useState(false);
  const verifySeqRef = useRef(0);

  const verifySession = useCallback(async () => {
    const activeToken = getOwnerToken();
    if (!activeToken) return;

    const seq = ++verifySeqRef.current;
    setStatus('checking');
    setVerifyError('');

    try {
      const verifiedUser = await fetchOwnerMe();
      if (seq !== verifySeqRef.current) return;

      const existing = getOwnerUser();
      const mergedUser = {
        ...(existing || {}),
        ...verifiedUser,
      };
      setOwner(mergedUser);
      setOwnerSession(activeToken, mergedUser);
      setStatus('authenticated');
    } catch (err) {
      if (seq !== verifySeqRef.current) return;
      if (err?.response?.status === 401) {
        return;
      }
      const parsed = parseApiError(err);
      setVerifyError(parsed.message);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    if (!token) return undefined;

    verifySession();

    const handleUnauthorized = () => {
      verifySeqRef.current += 1;
      navigate('/admin/login', {
        replace: true,
        state: { reason: 'expired', from: location.pathname },
      });
    };

    const handleStorage = (e) => {
      if ((e.key === OWNER_TOKEN_KEY || e.key === null) && !getOwnerToken()) {
        verifySeqRef.current += 1;
        navigate('/admin/login', {
          replace: true,
          state: { from: location.pathname },
        });
      }
    };

    window.addEventListener(OWNER_UNAUTHORIZED_EVENT, handleUnauthorized);
    window.addEventListener('storage', handleStorage);

    return () => {
      verifySeqRef.current += 1;
      window.removeEventListener(OWNER_UNAUTHORIZED_EVENT, handleUnauthorized);
      window.removeEventListener('storage', handleStorage);
    };
  }, [token, verifySession, navigate, location.pathname]);

  if (!token) {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  }

  async function handleLogout() {
    try {
      await Promise.race([
        unsubscribeDeviceFromPush().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    } catch {
      // Logout must always proceed
    }
    clearOwnerSession();
    showToast('Berhasil keluar dari akun Owner');
    navigate('/admin/login', { replace: true });
  }

  const tabClass = ({ isActive }) =>
    `inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors sm:min-h-[40px] ${
      isActive
        ? 'bg-sagumi-600 text-white shadow-sm'
        : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-50'
    }`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2.5 border-b border-stone-200 pb-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="relative min-w-0">
          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 pr-6 sm:flex-wrap sm:overflow-visible sm:pb-0 sm:pr-0">
            <NavLink to="/admin" end className={tabClass}>
              <ClipboardList className="h-4 w-4" />
              <span>Antrian Pesanan</span>
            </NavLink>
            <NavLink to="/admin/products" className={tabClass}>
              <Package className="h-4 w-4" />
              <span>Produk & Stok</span>
            </NavLink>
            <NavLink to="/admin/analytics" className={tabClass}>
              <BarChart3 className="h-4 w-4" />
              <span>Laporan Penjualan</span>
            </NavLink>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-stone-50 to-transparent sm:hidden"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {owner?.email && (
            <span className="hidden rounded-full border border-sagumi-200 bg-sagumi-50 px-3 py-1 text-xs font-medium text-sagumi-800 no-underline sm:inline-flex">
              {owner.email}
            </span>
          )}
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <HelpCircle className="h-3.5 w-3.5 text-sagumi-600" />
            <span>Panduan</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      <OwnerGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      {status === 'checking' && (
        <Card className="p-6">
          <Loader text="Memverifikasi sesi Owner..." />
        </Card>
      )}

      {status === 'error' && (
        <Card className="space-y-4 border-red-200 bg-red-50/60 p-6 text-center">
          <AlertCircle className="mx-auto h-9 w-9 text-red-600" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-red-900">Gagal memverifikasi sesi</h2>
            <p className="text-sm text-red-700">{verifyError}</p>
          </div>
          <div className="flex items-center justify-center gap-2">
            <Button size="sm" onClick={verifySession}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Lagi</span>
            </Button>
            <Button size="sm" variant="outline" onClick={handleLogout}>
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </Button>
          </div>
        </Card>
      )}

      {status === 'authenticated' && (
        <>
          <OwnerPushControl />
          <Outlet />
        </>
      )}
    </div>
  );
}
