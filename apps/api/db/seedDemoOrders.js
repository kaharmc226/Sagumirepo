import { env } from '../src/config/env.js';
import { supabase } from '../src/config/supabase.js';

const LEGACY_DEMO_PREFIX = 'SGM-DEMO-';
const DEMO_REF_PATTERN = 'SGM-%-DM%';
const DEFAULT_PROOF_CANDIDATES = ['dummy_receipt.jpeg', 'proofs/dummy_receipt.jpeg'];
const DELETE_CHUNK_SIZE = 200;
const PAGE_SIZE = 1000;
const STORAGE_LIST_LIMIT = 100;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

const DEMO_SPEC = [
  {
    daysAgo: 13,
    hoursAgo: 2,
    status: 'SELESAI',
    customerName: 'Siti Rahmawati',
    customerPhone: '081241201101',
    address: 'Jl. MT Haryono No. 18, Kel. Wuawua, Kendari',
    notes: 'Packing kardus rapi ya, untuk oleh-oleh',
    items: [[0, 2], [1, 1]],
  },
  {
    daysAgo: 11,
    hoursAgo: 4,
    status: 'SELESAI',
    customerName: 'Budi Santoso',
    customerPhone: '081342881102',
    address: 'Jl. Malik Raya No. 7, Kec. Mandonga, Kendari',
    notes: null,
    items: [[2, 2], [4, 1]],
  },
  {
    daysAgo: 9,
    hoursAgo: 3,
    status: 'SELESAI',
    customerName: 'Dewi Lestari',
    customerPhone: '085241901103',
    address: 'Jl. Brigjen M. Yoenoes No. 24, Kec. Kadia, Kendari',
    notes: 'Kirim siang setelah jam 13.00 WITA',
    items: [[0, 3], [3, 1]],
  },
  {
    daysAgo: 8,
    hoursAgo: 6,
    status: 'DIBATALKAN',
    customerName: 'Hendra Wijaya',
    customerPhone: '082190111104',
    address: 'Jl. Ahmad Yani No. 55, Kec. Baruga, Kendari',
    notes: 'Batal pesan, salah pilih varian',
    items: [[1, 2]],
  },
  {
    daysAgo: 7,
    hoursAgo: 5,
    status: 'SELESAI',
    customerName: 'Wa Ode Fitriani',
    customerPhone: '081245671105',
    address: 'Jl. Saranani No. 12, Kel. Korumba, Kendari',
    notes: null,
    items: [[4, 2], [0, 2]],
  },
  {
    daysAgo: 5,
    hoursAgo: 2,
    status: 'SELESAI',
    customerName: 'Andi Pratama',
    customerPhone: '085399121106',
    address: 'Jl. Edi Sabara No. 30, Kendari Barat',
    notes: 'Titip di resepsionis kantor',
    items: [[1, 3], [2, 1]],
  },
  {
    daysAgo: 4,
    hoursAgo: 7,
    status: 'SELESAI',
    customerName: 'Nurul Hidayah',
    customerPhone: '082291341107',
    address: 'Jl. Poros Anduonohu No. 9, Kec. Poasia, Kendari',
    notes: 'Untuk suguhan acara keluarga besok pagi',
    items: [[0, 2], [3, 2], [4, 1]],
  },
  {
    daysAgo: 2,
    hoursAgo: 3,
    status: 'SELESAI',
    customerName: 'La Ode Akbar',
    customerPhone: '081355781108',
    address: 'Jl. Sao-Sao No. 41, Kel. Bende, Kendari',
    notes: null,
    items: [[2, 3], [1, 1]],
  },
  {
    daysAgo: 1,
    hoursAgo: 4,
    status: 'SIAP_DIKIRIM',
    customerName: 'Putri Maharani',
    customerPhone: '085244321109',
    address: 'Jl. Jend. Ahmad Yani No. 14, Kel. Wua-Wua, Kendari',
    notes: 'Mohon hubungi WA sebelum kurir berangkat',
    items: [[0, 2], [4, 2]],
  },
  {
    daysAgo: 1,
    hoursAgo: 8,
    status: 'SIAP_DIKIRIM',
    customerName: 'Rizky Ramadhan',
    customerPhone: '081248901110',
    address: 'Jl. Diponegoro No. 62, Kel. Punggaloba, Kendari',
    notes: null,
    items: [[1, 2], [3, 2]],
  },
  {
    daysAgo: 0,
    hoursAgo: 3,
    status: 'DIPROSES',
    customerName: 'Nadia Kusuma',
    customerPhone: '082188451111',
    address: 'Jl. Abdullah Silondae No. 21, Kec. Mandonga, Kendari',
    notes: 'Minta plastik tambahan ya kak',
    items: [[0, 3], [2, 2]],
  },
  {
    daysAgo: 0,
    hoursAgo: 1,
    status: 'MENUNGGU_KONFIRMASI',
    customerName: 'Fajar Nugroho',
    customerPhone: '085341231112',
    address: 'Jl. Chairil Anwar No. 8, Kel. Wuawua, Kendari',
    notes: 'Sudah transfer via BRI a.n. Fajar',
    items: [[4, 2], [1, 1]],
  },
  {
    daysAgo: 0,
    hoursAgo: 0,
    status: 'MENUNGGU_KONFIRMASI',
    customerName: 'Aulia Rahma',
    customerPhone: '081243211113',
    address: 'Jl. Martandu No. 33, Kel. Kambu, Kendari',
    notes: 'Diambil sore atau kirim ojol',
    items: [[0, 2], [3, 1]],
  },
];

const witaDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Makassar',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function formatWitaYmd(isoString) {
  const parts = witaDateFormatter.formatToParts(new Date(isoString));
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  return `${year}${month}${day}`;
}

function buildIsoTimestamp(daysAgo, hoursAgo) {
  const targetMs = Date.now() - daysAgo * MS_PER_DAY - hoursAgo * MS_PER_HOUR;
  return new Date(Math.min(targetMs, Date.now() - 60_000)).toISOString();
}

function printHelp() {
  console.log(`Penggunaan:
  npm run seed:demo-orders --workspace @sagumi/api -- [opsi]

Mode:
  (tanpa opsi)      Hapus data demo lama lalu isi 13 pesanan dummy rapi
  --clean           Hapus data demo saja (SGM-DEMO-* dan SGM-*-DM*)
  --clean-all       Hapus SEMUA pesanan di database + file bukti tes di folder proofs/
  --reset           Jalankan --clean-all lalu isi ulang 13 pesanan dummy rapi

Opsi tambahan:
  --proof=<path>    Gunakan path bukti transfer tertentu di bucket '${env.supabaseStorageBucket}'
  --no-proof        Jangan lampirkan gambar bukti transfer (set NULL)
  --help, -h        Tampilkan bantuan ini`);
}

async function canSignProofPath(proofPath) {
  const { data, error } = await supabase.storage
    .from(env.supabaseStorageBucket)
    .createSignedUrl(proofPath, 60);

  return !error && Boolean(data?.signedUrl);
}

async function resolveProofPath(args) {
  if (args.includes('--no-proof')) {
    return null;
  }

  const proofArg = args.find((arg) => arg.startsWith('--proof='));
  const explicitPath = proofArg
    ? proofArg.slice('--proof='.length).trim()
    : (process.env.DEMO_PAYMENT_PROOF_PATH || '').trim();

  if (explicitPath) {
    const valid = await canSignProofPath(explicitPath);
    if (!valid) {
      console.warn(
        `Peringatan: path bukti '${explicitPath}' tidak ditemukan di bucket '${env.supabaseStorageBucket}'. Menggunakan NULL.`,
      );
      return null;
    }
    return explicitPath;
  }

  for (const candidate of DEFAULT_PROOF_CANDIDATES) {
    const valid = await canSignProofPath(candidate);
    if (valid) {
      return candidate;
    }
  }

  console.warn(
    `Catatan: tidak ditemukan file dummy (${DEFAULT_PROOF_CANDIDATES.join(' / ')}) di bucket '${env.supabaseStorageBucket}'. Menggunakan NULL.`,
  );
  return null;
}

async function deleteOrderIds(ids) {
  if (ids.length === 0) {
    return 0;
  }

  for (let i = 0; i < ids.length; i += DELETE_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + DELETE_CHUNK_SIZE);
    const { error } = await supabase.from('orders').delete().in('id', chunk);
    if (error) {
      throw new Error(`Gagal menghapus pesanan: ${error.message}`);
    }
  }

  return ids.length;
}

async function cleanDemoOrders() {
  const [legacyRes, currentRes] = await Promise.all([
    supabase.from('orders').select('id').like('reference_code', `${LEGACY_DEMO_PREFIX}%`),
    supabase.from('orders').select('id').like('reference_code', DEMO_REF_PATTERN),
  ]);

  if (legacyRes.error) {
    throw new Error(`Gagal memeriksa data demo lama: ${legacyRes.error.message}`);
  }
  if (currentRes.error) {
    throw new Error(`Gagal memeriksa data demo: ${currentRes.error.message}`);
  }

  const uniqueIds = Array.from(
    new Set([...(legacyRes.data || []), ...(currentRes.data || [])].map((row) => row.id)),
  );

  return deleteOrderIds(uniqueIds);
}

async function cleanAllOrders() {
  const ids = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabase
      .from('orders')
      .select('id')
      .order('created_at', { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(`Gagal membaca daftar pesanan: ${error.message}`);
    }

    const batch = data || [];
    if (batch.length === 0) {
      break;
    }

    for (const row of batch) {
      ids.push(row.id);
    }

    if (batch.length < PAGE_SIZE) {
      break;
    }
    from += PAGE_SIZE;
  }

  return deleteOrderIds(ids);
}

async function cleanTestProofFiles(protectedPath) {
  let removed = 0;

  while (true) {
    const { data, error } = await supabase.storage
      .from(env.supabaseStorageBucket)
      .list('proofs', { limit: STORAGE_LIST_LIMIT });

    if (error) {
      throw new Error(`Gagal membaca folder proofs/ di storage: ${error.message}`);
    }

    const batch = (data || [])
      .filter((item) => item && item.id && item.name && item.name !== '.emptyFolderPlaceholder')
      .map((item) => `proofs/${item.name}`)
      .filter((fullPath) => fullPath !== protectedPath);

    if (batch.length === 0) {
      break;
    }

    const { error: removeError } = await supabase.storage
      .from(env.supabaseStorageBucket)
      .remove(batch);

    if (removeError) {
      throw new Error(`Gagal menghapus file bukti tes di storage: ${removeError.message}`);
    }

    removed += batch.length;
  }

  return removed;
}

function buildHistoryEntries(orderId, status, createdAtIso) {
  const startMs = Date.parse(createdAtIso);
  const nowMs = Date.now();
  const stepTime = (offsetMinutes) =>
    new Date(Math.min(startMs + offsetMinutes * 60_000, nowMs)).toISOString();

  const entries = [
    {
      order_id: orderId,
      status: 'MENUNGGU_KONFIRMASI',
      note: 'Pesanan diterima dan menunggu verifikasi pembayaran',
      changed_by: 'system',
      created_at: stepTime(0),
    },
  ];

  if (status === 'DIBATALKAN') {
    entries.push({
      order_id: orderId,
      status: 'DIBATALKAN',
      note: 'Pesanan dibatalkan atas permintaan pelanggan',
      changed_by: 'owner',
      created_at: stepTime(25),
    });
    return entries;
  }

  if (['DIPROSES', 'SIAP_DIKIRIM', 'SELESAI'].includes(status)) {
    entries.push({
      order_id: orderId,
      status: 'DIPROSES',
      note: 'Bukti transfer terverifikasi, pesanan sedang disiapkan',
      changed_by: 'owner',
      created_at: stepTime(20),
    });
  }

  if (['SIAP_DIKIRIM', 'SELESAI'].includes(status)) {
    entries.push({
      order_id: orderId,
      status: 'SIAP_DIKIRIM',
      note: 'Pesanan selesai dikemas dan siap dikirim',
      changed_by: 'owner',
      created_at: stepTime(65),
    });
  }

  if (status === 'SELESAI') {
    entries.push({
      order_id: orderId,
      status: 'SELESAI',
      note: 'Pesanan telah diterima pelanggan',
      changed_by: 'owner',
      created_at: stepTime(150),
    });
  }

  return entries;
}

async function seedDemoOrders(proofPath, { skipDemoCleanup = false } = {}) {
  if (!skipDemoCleanup) {
    const removedCount = await cleanDemoOrders();
    if (removedCount > 0) {
      console.log(`Membersihkan ${removedCount} pesanan demo lama terlebih dahulu.`);
    }
  }

  const { data: products, error: prodError } = await supabase
    .from('products')
    .select('id, name, price')
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });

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
    const createdAt = buildIsoTimestamp(spec.daysAgo, spec.hoursAgo);
    const refCode = `SGM-${formatWitaYmd(createdAt)}-DM${num}`;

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
      customer_name: spec.customerName,
      customer_phone: spec.customerPhone,
      address: spec.address,
      notes: spec.notes,
      subtotal,
      shipping_fee: 0,
      total: subtotal,
      payment_proof_url: proofPath,
      status: spec.status,
      created_at: createdAt,
      updated_at: createdAt,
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

  console.log(
    `Berhasil menambahkan ${insertedOrders.length} pesanan demo (DM01..DM${String(insertedOrders.length).padStart(2, '0')}).`,
  );
  console.log(`Bukti transfer: ${proofPath ?? 'NULL (tanpa gambar)'}`);
  console.log('Perintah berguna lainnya:');
  console.log('  npm run seed:demo-orders --workspace @sagumi/api -- --clean');
  console.log('  npm run seed:demo-orders --workspace @sagumi/api -- --clean-all');
  console.log('  npm run seed:demo-orders --workspace @sagumi/api -- --reset');
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }

  const isClean = args.includes('--clean');
  const isCleanAll = args.includes('--clean-all');
  const isReset = args.includes('--reset');

  if (isClean && (isCleanAll || isReset)) {
    throw new Error('Gunakan salah satu mode saja: --clean, --clean-all, atau --reset.');
  }

  if (isClean) {
    const deleted = await cleanDemoOrders();
    console.log(
      `Berhasil membersihkan ${deleted} pesanan demo (${LEGACY_DEMO_PREFIX}* & ${DEMO_REF_PATTERN}).`,
    );
    return;
  }

  const proofPath = await resolveProofPath(args);

  if (isCleanAll || isReset) {
    const deletedOrders = await cleanAllOrders();
    const deletedProofs = await cleanTestProofFiles(proofPath);
    console.log(`Berhasil membersihkan ${deletedOrders} pesanan dari database.`);
    console.log(
      `Berhasil membersihkan ${deletedProofs} file bukti tes di folder proofs/ (file '${proofPath ?? '-'}' tetap aman).`,
    );

    if (isCleanAll && !isReset) {
      return;
    }

    await seedDemoOrders(proofPath, { skipDemoCleanup: true });
    return;
  }

  await seedDemoOrders(proofPath);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
