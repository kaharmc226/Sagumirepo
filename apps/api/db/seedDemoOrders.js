import { supabase } from '../src/config/supabase.js';

const DEMO_PREFIX = 'SGM-DEMO-';
const MS_PER_DAY = 86_400_000;

const DEMO_SPEC = [
  { daysAgo: 17, hourUtc: 2, status: 'SELESAI', items: [[0, 3], [1, 1]] },
  { daysAgo: 16, hourUtc: 5, status: 'SELESAI', items: [[0, 2], [4, 1]] },
  { daysAgo: 15, hourUtc: 3, status: 'DIBATALKAN', items: [[1, 4], [9, 1]] },
  { daysAgo: 14, hourUtc: 7, status: 'SELESAI', items: [[2, 2], [0, 1]] },
  { daysAgo: 13, hourUtc: 4, status: 'SELESAI', items: [[0, 4], [11, 1]] },
  { daysAgo: 12, hourUtc: 8, status: 'SELESAI', items: [[1, 2], [3, 1]] },
  { daysAgo: 10, hourUtc: 2, status: 'SELESAI', items: [[9, 2], [4, 1]] },
  { daysAgo: 9, hourUtc: 6, status: 'SELESAI', items: [[0, 3], [1, 2]] },
  { daysAgo: 8, hourUtc: 3, status: 'DIBATALKAN', items: [[11, 2]] },
  { daysAgo: 7, hourUtc: 9, status: 'SELESAI', items: [[4, 2], [0, 2]] },
  { daysAgo: 6, hourUtc: 4, status: 'SELESAI', items: [[1, 3], [6, 1]] },
  { daysAgo: 5, hourUtc: 5, status: 'SELESAI', items: [[0, 4], [2, 2]] },
  { daysAgo: 4, hourUtc: 7, status: 'SELESAI', items: [[9, 1], [11, 1]] },
  { daysAgo: 3, hourUtc: 2, status: 'SELESAI', items: [[0, 2], [1, 3]] },
  { daysAgo: 3, hourUtc: 10, status: 'SELESAI', items: [[4, 2], [7, 2]] },
  { daysAgo: 2, hourUtc: 3, status: 'SIAP_DIKIRIM', items: [[0, 3], [9, 1]] },
  { daysAgo: 2, hourUtc: 8, status: 'SIAP_DIKIRIM', items: [[1, 2], [4, 1]] },
  { daysAgo: 1, hourUtc: 4, status: 'DIPROSES', items: [[0, 2], [11, 1]] },
  { daysAgo: 0, hourUtc: 1, status: 'MENUNGGU_KONFIRMASI', items: [[0, 3], [1, 1]] },
  { daysAgo: 0, hourUtc: 3, status: 'MENUNGGU_KONFIRMASI', items: [[4, 1], [9, 1]] },
];

async function cleanDemoOrders() {
  const { data: existing, error: fetchError } = await supabase
    .from('orders')
    .select('id')
    .like('reference_code', `${DEMO_PREFIX}%`);

  if (fetchError) {
    throw new Error(`Gagal memeriksa data demo: ${fetchError.message}`);
  }

  if (!existing || existing.length === 0) {
    return 0;
  }

  const ids = existing.map((row) => row.id);
  const { error: deleteError } = await supabase.from('orders').delete().in('id', ids);
  if (deleteError) {
    throw new Error(`Gagal menghapus data demo: ${deleteError.message}`);
  }

  return ids.length;
}

function buildIsoTimestamp(daysAgo, hourUtc) {
  const now = new Date();
  const baseMidnightUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const targetMs = baseMidnightUtc - daysAgo * MS_PER_DAY + hourUtc * 3_600_000;
  return new Date(Math.min(targetMs, Date.now() - 60_000)).toISOString();
}

function buildHistoryEntries(orderId, status, createdAtIso) {
  const startMs = Date.parse(createdAtIso);
  const stepTime = (offsetMinutes) => new Date(startMs + offsetMinutes * 60_000).toISOString();

  const entries = [
    {
      order_id: orderId,
      status: 'MENUNGGU_KONFIRMASI',
      note: 'Pesanan diterima (data demo)',
      changed_by: 'system',
      created_at: stepTime(0),
    },
  ];

  if (status === 'DIBATALKAN') {
    entries.push({
      order_id: orderId,
      status: 'DIBATALKAN',
      note: 'Dibatalkan (data demo)',
      changed_by: 'demo-seed',
      created_at: stepTime(25),
    });
    return entries;
  }

  if (['DIPROSES', 'SIAP_DIKIRIM', 'SELESAI'].includes(status)) {
    entries.push({
      order_id: orderId,
      status: 'DIPROSES',
      note: 'Pembayaran terverifikasi (data demo)',
      changed_by: 'demo-seed',
      created_at: stepTime(20),
    });
  }

  if (['SIAP_DIKIRIM', 'SELESAI'].includes(status)) {
    entries.push({
      order_id: orderId,
      status: 'SIAP_DIKIRIM',
      note: 'Pesanan selesai dikemas (data demo)',
      changed_by: 'demo-seed',
      created_at: stepTime(60),
    });
  }

  if (status === 'SELESAI') {
    entries.push({
      order_id: orderId,
      status: 'SELESAI',
      note: 'Pesanan selesai (data demo)',
      changed_by: 'demo-seed',
      created_at: stepTime(120),
    });
  }

  return entries;
}

async function seedDemoOrders() {
  const removedCount = await cleanDemoOrders();
  if (removedCount > 0) {
    console.log(`Membersihkan ${removedCount} pesanan demo lama terlebih dahulu.`);
  }

  const { data: products, error: prodError } = await supabase
    .from('products')
    .select('id, name, price')
    .order('created_at', { ascending: true });

  if (prodError) {
    throw new Error(`Gagal memuat katalog produk: ${prodError.message}`);
  }
  if (!products || products.length === 0) {
    throw new Error('Tabel products masih kosong. Jalankan seed.sql terlebih dahulu.');
  }

  const ordersToInsert = [];
  const itemsByRef = new Map();
  const statusByRef = new Map();

  DEMO_SPEC.forEach((spec, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const refCode = `${DEMO_PREFIX}${num}`;
    const createdAt = buildIsoTimestamp(spec.daysAgo, spec.hourUtc);

    const lineItems = spec.items.map(([prodIdx, qty]) => {
      const product = products[prodIdx % products.length];
      return {
        product_id: product.id,
        product_name_snapshot: product.name,
        qty,
        unit_price: product.price,
        line_total: product.price * qty,
      };
    });

    const subtotal = lineItems.reduce((sum, item) => sum + item.line_total, 0);

    ordersToInsert.push({
      reference_code: refCode,
      customer_name: `Pelanggan Demo ${num}`,
      customer_phone: `0812000000${num}`,
      address: `Kendari (Data Demo ${num})`,
      notes: 'Data demo untuk uji Laporan Penjualan',
      subtotal,
      shipping_fee: 0,
      total: subtotal,
      payment_proof_url: null,
      status: spec.status,
      created_at: createdAt,
    });

    itemsByRef.set(refCode, lineItems);
    statusByRef.set(refCode, { status: spec.status, createdAt });
  });

  const { data: insertedOrders, error: orderInsertError } = await supabase
    .from('orders')
    .insert(ordersToInsert)
    .select('id, reference_code');

  if (orderInsertError) {
    throw new Error(`Gagal menyimpan pesanan demo: ${orderInsertError.message}`);
  }

  const allItems = [];
  const allHistory = [];

  for (const order of insertedOrders) {
    const lineItems = itemsByRef.get(order.reference_code) || [];
    for (const item of lineItems) {
      allItems.push({ ...item, order_id: order.id });
    }
    const meta = statusByRef.get(order.reference_code);
    allHistory.push(...buildHistoryEntries(order.id, meta.status, meta.createdAt));
  }

  const { error: itemsError } = await supabase.from('order_items').insert(allItems);
  if (itemsError) {
    await cleanDemoOrders();
    throw new Error(`Gagal menyimpan item pesanan demo: ${itemsError.message}`);
  }

  const { error: historyError } = await supabase.from('order_status_history').insert(allHistory);
  if (historyError) {
    await cleanDemoOrders();
    throw new Error(`Gagal menyimpan riwayat status demo: ${historyError.message}`);
  }

  console.log(`Berhasil menambahkan ${insertedOrders.length} pesanan demo (${DEMO_PREFIX}01..${DEMO_PREFIX}20).`);
  console.log('Untuk menghapus semua data demo nanti, jalankan:');
  console.log('  npm run seed:demo-orders --workspace @sagumi/api -- --clean');
}

async function main() {
  const isClean = process.argv.includes('--clean');
  if (isClean) {
    const deleted = await cleanDemoOrders();
    console.log(`Berhasil membersihkan ${deleted} pesanan demo (${DEMO_PREFIX}*).`);
    return;
  }

  await seedDemoOrders();
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

