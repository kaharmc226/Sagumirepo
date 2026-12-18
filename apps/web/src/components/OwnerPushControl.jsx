import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, Loader2, Send } from 'lucide-react';
import { fetchAdminPushConfig, parseApiError, sendAdminTestPush } from '../lib/api';
import {
  getExistingPushSubscription,
  getNotificationPermission,
  isPushSupported,
  subscribeDeviceToPush,
  syncActivePushSubscription,
  unsubscribeDeviceFromPush,
} from '../lib/pushNotifications';
import { useCart } from '../lib/CartContext';

export default function OwnerPushControl() {
  const { showToast } = useCart();

  const [supported] = useState(() => isPushSupported());
  const [config, setConfig] = useState({ loaded: false, configured: false, publicKey: null });
  const [permission, setPermission] = useState(() => getNotificationPermission());
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  const refreshStatus = useCallback(async () => {
    if (!supported) return;

    try {
      const data = await fetchAdminPushConfig();
      const configured = Boolean(data?.configured && data?.public_key);
      const publicKey = data?.public_key || null;
      setConfig({ loaded: true, configured, publicKey });
      setPermission(getNotificationPermission());

      if (!configured) {
        setSubscribed(false);
        return;
      }

      const existing = await getExistingPushSubscription();
      setSubscribed(Boolean(existing));

      if (existing && getNotificationPermission() === 'granted') {
        await syncActivePushSubscription(publicKey).catch(() => {});
      }
    } catch {
      setConfig((prev) => ({ ...prev, loaded: true }));
    }
  }, [supported]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  if (!supported || !config.loaded || !config.configured) {
    return null;
  }

  async function handleEnable() {
    setBusy(true);
    try {
      await subscribeDeviceToPush(config.publicKey);
      setPermission(getNotificationPermission());
      setSubscribed(true);
      showToast('Notifikasi pesanan masuk berhasil diaktifkan di perangkat ini');
    } catch (err) {
      setPermission(getNotificationPermission());
      if (err?.code === 'PERMISSION_DENIED') {
        showToast('Izin notifikasi ditolak browser. Aktifkan lewat pengaturan situs.');
      } else {
        showToast(err?.response ? parseApiError(err).message : err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setBusy(true);
    try {
      await unsubscribeDeviceFromPush();
      setSubscribed(false);
      showToast('Notifikasi pesanan di perangkat ini dimatikan');
    } catch (err) {
      showToast(err?.response ? parseApiError(err).message : 'Gagal mematikan notifikasi');
    } finally {
      setBusy(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    try {
      const result = await sendAdminTestPush();
      if (result?.sent > 0) {
        showToast('Notifikasi uji terkirim — cek banner notifikasi perangkat Anda');
      } else {
        showToast('Perangkat ini belum menerima notifikasi uji. Coba aktifkan ulang.');
      }
    } catch (err) {
      showToast(parseApiError(err).message);
    } finally {
      setTesting(false);
    }
  }

  if (permission === 'denied') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
        <div className="flex items-center gap-2">
          <BellOff className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Izin notifikasi sedang diblokir browser. Buka ikon gembok di bilah alamat lalu ubah
            Notifikasi ke <strong>Izinkan</strong> agar pesanan baru langsung muncul.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2.5 rounded-xl border border-stone-200 bg-white px-3 py-2 shadow-sm sm:gap-3 sm:px-3.5 sm:py-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
        {subscribed ? (
          <>
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <BellRing className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-stone-900 sm:text-sm">
                <span className="sm:hidden">Notifikasi Aktif</span>
                <span className="hidden sm:inline">Notifikasi Pesanan Aktif</span>
              </p>
              <p className="hidden text-xs text-stone-500 sm:block">
                Perangkat ini akan berbunyi saat ada pesanan baru masuk.
              </p>
            </div>
          </>
        ) : (
          <>
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sagumi-100 text-sagumi-700">
              <Bell className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-stone-900 sm:text-sm">
                Notifikasi Pesanan
              </p>
              <p className="truncate text-[11px] text-stone-500 sm:hidden">
                Info pesanan baru di HP
              </p>
              <p className="hidden text-xs text-stone-500 sm:block">
                Aktifkan agar pesanan baru langsung tampil di notifikasi HP/laptop.
              </p>
            </div>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {subscribed ? (
          <>
            <button
              type="button"
              disabled={testing || busy}
              onClick={handleTest}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-50 sm:min-h-[36px] sm:gap-1.5 sm:px-3"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Tes</span>
            </button>
            <button
              type="button"
              disabled={busy || testing}
              onClick={handleDisable}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-50 disabled:opacity-50 sm:min-h-[36px] sm:gap-1.5 sm:px-3"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BellOff className="h-3.5 w-3.5" />
              )}
              <span>Matikan</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={handleEnable}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-sagumi-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-sagumi-700 disabled:bg-sagumi-300 sm:min-h-[36px] sm:px-3.5"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Bell className="h-3.5 w-3.5" />
            )}
            <span>Aktifkan</span>
          </button>
        )}
      </div>
    </div>
  );
}

