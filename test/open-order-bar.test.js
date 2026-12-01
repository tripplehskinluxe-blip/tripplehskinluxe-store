import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const co = fs.readFileSync('app/(store)/checkout/page.js', 'utf8');
const cf = fs.readFileSync('app/(store)/order/confirmation/page.js', 'utf8');
const tr = fs.readFileSync('app/(store)/track-order/page.js', 'utf8');
test('the checkout bar is pinned above the mobile menu, in red, with the agreed wording', () => {
  assert.match(co, /position: 'fixed'/);
  assert.match(co, /bottom: 72/);
  assert.match(co, /#B42318/);
  assert.match(co, /Your order is still open\./);
  assert.doesNotMatch(co, /is waiting for payment/);
});
test('the cancel pill cancels through the existing cancel rules and returns stock', () => {
  assert.match(co, /Cancel order and return stock/);
  assert.match(co, /fetch\('\/api\/orders\/cancel'/);
  assert.match(co, /phone: d\.phone, payment_url/);
});
test('confirmation and track-order use the agreed wording', () => {
  assert.match(cf, /Your order is still open\./);
  assert.match(tr, /Your order is still open\./);
  assert.doesNotMatch(cf, /can complete the payment at any time/);
  assert.doesNotMatch(tr, /can complete the payment at any time/);
});
