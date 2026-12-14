import { formatRupiah } from './api';

/**
 * Normalize an Indonesian phone number to `62...` digits for `wa.me` links.
 */
export function normalizeIndonesianPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

/**
 * Return configured Owner WhatsApp number (`VITE_OWNER_WHATSAPP`) normalized for `wa.me`, or `""` if unset.
 */
export function getOwnerWhatsAppNumber() {
  return normalizeIndonesianPhone(import.meta.env.VITE_OWNER_WHATSAPP || '');
}

/**
 * Format multi-line order summary text from a submitted customer order snapshot.
 */
export function buildCustomerOrderSummaryText(order) {
  const itemLines = (order?.items || []).map(
    (item) => `- ${item.product_name} x${item.qty} (${formatRupiah(item.line_total)})`,
  );

  const lines = [
    'Halo Sagumi, saya baru saja membuat pesanan melalui website:',
    '',
    `Kode Pesanan: ${order?.reference_code || '-'}`,
    `Nama: ${order?.customer_name || '-'}`,
    `Alamat: ${order?.address || '-'}`,
    '',
    'Rincian Pesanan:',
    ...(itemLines.length > 0 ? itemLines : ['-']),
    '',
    `Total: ${formatRupiah(order?.total)}`,
  ];

  if (order?.notes) {
    lines.push(`Catatan: ${order.notes}`);
  }
  lines.push('Bukti transfer sudah saya unggah di website. Mohon konfirmasinya ya kak!');

  return lines.join('\n');
}

/**
 * Build a `wa.me` URL targeting the Owner WhatsApp number prefilled with the customer's order details.
 * Returns `null` when `VITE_OWNER_WHATSAPP` is not configured.
 */
export function buildOwnerConfirmationWhatsAppUrl(order) {
  const ownerNumber = getOwnerWhatsAppNumber();
  if (!ownerNumber || !order?.reference_code) return null;
  const text = buildCustomerOrderSummaryText(order);
  return `https://wa.me/${ownerNumber}?text=${encodeURIComponent(text)}`;
}

/**
 * Build a status-aware `wa.me` URL for the Owner to message the customer from AdminDashboardPage.
 */
export function buildCustomerStatusWhatsAppUrl(order) {
  const normalizedPhone = normalizeIndonesianPhone(order?.customer_phone);
  if (!normalizedPhone || !order?.reference_code) return null;

  const itemSummary = (order.items || [])
    .map((item) => `${item.qty}x ${item.product_name}`)
    .join(', ');

  let statusLine;
  switch (order.status) {
    case 'DIPROSES':
      statusLine = `pesanan *${order.reference_code}* sudah kami terima pembayarannya dan sedang kami *proses/siapkan*.`;
      break;
    case 'SIAP_DIKIRIM':
      statusLine = `pesanan *${order.reference_code}* sudah *siap dikirim*. Mohon tunggu informasi pengirimannya ya kak.`;
      break;
    case 'SELESAI':
      statusLine = `pesanan *${order.reference_code}* telah *selesai*. Terima kasih sudah berbelanja di Sagumi!`;
      break;
    case 'DIBATALKAN':
      statusLine = `mengenai pesanan *${order.reference_code}* (status: *Dibatalkan*), kami ingin mengonfirmasi lebih lanjut.`;
      break;
    default:
      statusLine = `kami dari Sagumi ingin mengonfirmasi pesanan *${order.reference_code}*.`;
  }

  const lines = [`Halo Kak ${order.customer_name || ''}, ${statusLine}`.trim()];
  if (itemSummary) {
    lines.push(`Item: ${itemSummary} (Total: ${formatRupiah(order.total)})`);
  }

  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

