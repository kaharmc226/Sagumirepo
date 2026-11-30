const PHONE_REGEX = /^[0-9+\-\s()]{8,20}$/;

/**
 * Validate checkout form fields, cart items, and optional payment proof path
 * matching `apps/api/src/validators/orders.validator.js`.
 */
export function validateCheckoutForm({
  form,
  items = [],
  paymentProofUrl = '',
  requirePaymentProof = true,
}) {
  const errors = {};

  const customerName = String(form?.customer_name || '').trim();
  const customerPhone = String(form?.customer_phone || '').trim();
  const address = String(form?.address || '').trim();
  const notes = String(form?.notes || '').trim();

  if (!customerName) {
    errors.customer_name = 'Nama lengkap wajib diisi.';
  } else if (customerName.length < 2) {
    errors.customer_name = 'Nama lengkap minimal 2 karakter.';
  } else if (customerName.length > 120) {
    errors.customer_name = 'Nama lengkap maksimal 120 karakter.';
  }

  if (!customerPhone) {
    errors.customer_phone = 'Nomor WhatsApp / HP wajib diisi.';
  } else if (!PHONE_REGEX.test(customerPhone)) {
    errors.customer_phone = 'Nomor HP harus 8–20 karakter (angka, spasi, +, -, atau tanda kurung).';
  }

  if (!address) {
    errors.address = 'Alamat pengiriman wajib diisi.';
  } else if (address.length < 5) {
    errors.address = 'Alamat pengiriman minimal 5 karakter.';
  } else if (address.length > 500) {
    errors.address = 'Alamat pengiriman maksimal 500 karakter.';
  }

  if (notes.length > 500) {
    errors.notes = 'Catatan maksimal 500 karakter.';
  }

  const hasValidItems =
    Array.isArray(items) &&
    items.length > 0 &&
    items.every((item) => item?.id && Number.isInteger(item?.qty) && item.qty >= 1);
  if (!hasValidItems) {
    errors.items = 'Keranjang harus berisi minimal 1 produk dengan jumlah valid.';
  }

  if (requirePaymentProof && !String(paymentProofUrl || '').trim()) {
    errors.payment_proof_url = 'Mohon unggah foto bukti transfer terlebih dahulu.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Build the normalized `POST /api/v1/orders` payload from checkout state.
 */
export function buildOrderPayload({ form, items = [], paymentProofUrl = '' }) {
  const trimmedNotes = String(form?.notes || '').trim();
  const payload = {
    customer_name: String(form?.customer_name || '').trim(),
    customer_phone: String(form?.customer_phone || '').trim(),
    address: String(form?.address || '').trim(),
    payment_proof_url: String(paymentProofUrl || '').trim(),
    items: items.map((item) => ({
      product_id: item.id,
      qty: item.qty,
    })),
  };

  if (trimmedNotes) {
    payload.notes = trimmedNotes;
  }

  return payload;
}

