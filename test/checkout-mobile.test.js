import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const co = fs.readFileSync('app/(store)/checkout/page.js', 'utf8');
const st = fs.readFileSync('app/api/orders/status/route.js', 'utf8');
const tr = fs.readFileSync('app/api/orders/track/route.js', 'utf8');
test('the pending order is checked on load and when the browser restores the page', () => {
  assert.match(co, /async function waitingFromStorage/);
  assert.match(co, /addEventListener\('pageshow'/);
  assert.match(co, /if \(e\.persisted\) \{ setBusy\(false\); checkWaiting\(\); \}/);
});
test('the payment link is kept on the device before the customer is sent to Paystack', () => {
  assert.match(co, /payment_url: data\.authorization_url/);
});
test('order lookups do not depend on the payment_url column', () => {
  assert.match(st, /const \{ data: pl \} = await db\.from\('orders'\)\.select\('payment_url'\)/);
  assert.match(tr, /\(await db\.from\('orders'\)\.select\('payment_url'\)/);
  assert.doesNotMatch(tr, /channel,payment_url'\)/);
});
