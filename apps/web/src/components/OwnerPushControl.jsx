import { useEffect, useState } from 'react';
import { Bell, BellOff, Loader2, Send } from 'lucide-react';
import { parseApiError, sendAdminPushTest } from '../lib/api';
import { useCart } from '../lib/CartContext';
import {
  disableOwnerPush,
  enableOwnerPush,
  getOwnerPushStatus,
} from '../lib/pushNotifications';

export default function OwnerPushControl() {
  const { showToast } = useCart();
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let active = true;
    getOwnerPushStatus()
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {
        if (active) setStatus(null);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!status) return null;

  async function handleToggle() {
    if (busy) return;

    if (status.needsHomeScreen) {
      showToast('Di iPhone/iPad: Share → Add to Home Screen dulu untuk aktifkan notifikasi.');
      return;
    }

    if (!status.supported) {
      showToast('Browser ini belum mendukung Web Push Notification.');
      return;
    }

    if (!status.enabledOnServer && !status.subscribed) {
      showToast('Notifikasi push belum aktif di server (VAPID key belum diisi).');
      return;
    }

    setBusy(true);
    try {
      if (status.subscribed) {
        await disableOwnerPush();
        setStatus((prev) => ({ ...prev, subscribed: false }));
        showToast('Notifikasi perangkat ini dinonaktifkan');
      } else {
        await enableOwnerPush();
        setStatus((prev) => ({ ...prev, subscribed: true, permission: 'granted' }));
        showToast('Notifikasi pesanan aktif di perangkat ini');
      }
    } catch (err) {
      const msg = err?.response ? parseApiError(err).message : err?.message;
      showToast(msg || 'Gagal mengubah pengaturan notifikasi');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTest() {
    if (testing || !status.subscribed) return;
    setTesting(true);
    try {
      const result = await sendAdminPushTest();
      if (result.sent > 0) {
        showToast(`Tes notifikasi terkirim ke ${result.sent} perangkat`);
      } else {
        showToast('Tidak ada perangkat aktif ditemukan; coba aktifkan ulang notifikasi.');
      }
    } catch (err) {
      showToast(parseApiError(err).message);
    } finally {
      setTesting(false);
    }
  }

  const isSubscribed = Boolean(status.subscribed);
  const titleText = status.needsHomeScreen
    ? 'Di iOS: tambahkan ke Home Screen dahulu untuk notifikasi'
    : !status.enabledOnServer
      ? 'VAPID key belum dikonfigurasi di server'
      : isSubscribed
        ? 'Notifikasi pesanan aktif — klik untuk menonaktifkan'
        : 'Aktifkan notifikasi pesanan di perangkat ini';

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={handleToggle}
        disabled={busy}
        title={titleText}
        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
          isSubscribed
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
        }`}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : isSubscribed ? (
          <Bell className="h-3.5 w-3.5 text-emerald-600" />
        ) : (
          <BellOff className="h-3.5 w-3.5 text-stone-400" />
        )}
        <span>{isSubscribed ? 'Notif Aktif' : 'Aktifkan Notif'}</span>
      </button>

      {isSubscribed && (
        <button
          type="button"
          onClick={handleSendTest}
          disabled={testing}
          title="Kirim tes notifikasi ke perangkat Owner"
          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50 disabled:opacity-60"
        >
          {testing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">Tes</span>
        </button>
      )}
    </div>
  );
}

