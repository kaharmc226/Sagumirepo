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
 * Format multi-line personal receipt summary text from a submitted customer order snapshot.
 */
export function buildCustomerOrderSummaryText(order) {
  const itemLines = (order?.items || []).map(
    (item) => `- ${item.product_name} x${item.qty} (${formatRupiah(item.line_total)})`,
  );

  const lines = [
    'Ringkasan Pesanan Sagumi',
    `Kode Pesanan: ${order?.reference_code || '-'}`,
    `Nama: ${order?.customer_name || '-'}`,
    `Alamat: ${order?.address || '-'}`,
    '',
    'Item:',
    ...(itemLines.length > 0 ? itemLines : ['-']),
    '',
    `Total: ${formatRupiah(order?.total)}`,
  ];

  if (order?.notes) {
    lines.push(`Catatan: ${order.notes}`);
  }

  return lines.join('\n');
}

/**
 * Build a `wa.me` inquiry URL from TrackingPage when a customer needs to ask the Owner about an order.
 * Returns `null` when `VITE_OWNER_WHATSAPP` is not configured.
 */
export function buildOwnerOrderInquiryWhatsAppUrl(order) {
  const ownerNumber = getOwnerWhatsAppNumber();
  if (!ownerNumber || !order?.reference_code) return null;

  const statusText = String(order.status || 'MENUNGGU_KONFIRMASI').replaceAll('_', ' ');
  const itemSummary = (order.items || [])
    .map((item) => `${item.qty}x ${item.product_name}`)
    .join(', ');

  const lines = [
    'Halo Sagumi, saya ingin menanyakan mengenai pesanan saya:',
    '',
    `Kode Pesanan: ${order.reference_code}`,
    `Status saat ini: ${statusText}`,
    ...(itemSummary ? [`Item: ${itemSummary}`] : []),
    `Total: ${formatRupiah(order.total)}`,
    '',
    'Pertanyaan / kendala saya: ',
  ];

  return `https://wa.me/${ownerNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
}

/**
 * Build a `wa.me` complaint escalation URL from ChatWidget when a customer needs direct Owner assistance.
 * Returns `null` when `VITE_OWNER_WHATSAPP` is not configured.
 */
export function buildOwnerComplaintWhatsAppUrl(complaintMessage = '') {
  const ownerNumber = getOwnerWhatsAppNumber();
  if (!ownerNumber) return null;

  const cleanedMessage = String(complaintMessage || '').trim().slice(0, 500);
  const lines = [
    'Halo Owner Sagumi, saya membutuhkan bantuan terkait kendala berikut:',
    '',
    ...(cleanedMessage ? [`Keluhan: ${cleanedMessage}`, ''] : []),
    'Kode Pesanan (jika ada): ',
  ];

  return `https://wa.me/${ownerNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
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

