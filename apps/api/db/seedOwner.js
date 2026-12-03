import bcrypt from 'bcryptjs';
import { supabase } from '../src/config/supabase.js';

function parseCliArgs(argv) {
  const parsed = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;

    const eqIdx = arg.indexOf('=');
    if (eqIdx !== -1) {
      const key = arg.slice(2, eqIdx);
      parsed[key] = arg.slice(eqIdx + 1);
      continue;
    }

    const key = arg.slice(2);
    const nextArg = argv[i + 1];
    if (nextArg && !nextArg.startsWith('--')) {
      parsed[key] = nextArg;
      i += 1;
    }
  }
  return parsed;
}

function printUsage() {
  console.error('Usage:');
  console.error('  OWNER_EMAIL="owner@sagumi.id" OWNER_PASSWORD="your-strong-password" npm run seed:owner --workspace @sagumi/api');
  console.error('  or: npm run seed:owner --workspace @sagumi/api -- --email owner@sagumi.id --password "your-strong-password" [--name "Owner Sagumi"]');
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const rawEmail = args.email || process.env.OWNER_EMAIL || '';
  const email = rawEmail.trim().toLowerCase();
  const password = args.password || process.env.OWNER_PASSWORD || '';
  const name = (args.name || process.env.OWNER_NAME || 'Owner Sagumi').trim() || 'Owner Sagumi';

  if (!email || !password) {
    console.error('Error: OWNER_EMAIL and OWNER_PASSWORD are required.');
    printUsage();
    process.exit(1);
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    console.error(`Error: Invalid email format "${email}".`);
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('Error: Password must be at least 8 characters long.');
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const { data, error } = await supabase
    .from('owner_users')
    .upsert(
      {
        email,
        password_hash: passwordHash,
        name,
      },
      { onConflict: 'email' },
    )
    .select('id, email, name, created_at')
    .single();

  if (error) {
    console.error('[Supabase] Failed to seed owner user:', error.message);
    process.exit(1);
  }

  console.log('Owner user seeded successfully:', {
    id: data.id,
    email: data.email,
    name: data.name,
  });
}

main().catch((err) => {
  console.error('Unexpected error while seeding owner user:', err);
  process.exit(1);
});

