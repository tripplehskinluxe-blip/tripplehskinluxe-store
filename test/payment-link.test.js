import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(f, 'utf8');
test('the payment page is saved on the order when it is created', () => {
  assert.match(read('app/api/paystack/initialize/route.js'), /update\(\{ payment_url: tx\.authorization_url \}\)/);
});
test('the payment page is shown only while the order is unpaid and not cancelled', () => {
  assert.match(read('app/api/orders/status/route.js'), /payment_status === 'unpaid' && data\.status !== 'cancelled'/);
  assert.match(read('app/api/orders/track/route.js'), /payment_status === 'unpaid' && o\.status !== 'cancelled'/);
});
test('the confirmation and track pages offer a way back to payment', () => {
  assert.match(read('app/(store)/order/confirmation/page.js'), /Go back to payment page/);
  assert.match(read('app/(store)/track-order/page.js'), /Go back to payment page/);
});
test('the migration adds the column', () => {
  assert.match(read('supabase/022_payment_link.sql'), /ADD COLUMN IF NOT EXISTS payment_url text/);
});
