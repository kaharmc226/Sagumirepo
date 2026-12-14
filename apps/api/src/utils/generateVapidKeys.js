import { generateVAPIDKeys } from 'web-push';

const keys = generateVAPIDKeys();

console.log('# Copy values below into .env and Render Dashboard (sagumi-api-staging)');
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('VAPID_SUBJECT=mailto:owner@sagumi.id');
