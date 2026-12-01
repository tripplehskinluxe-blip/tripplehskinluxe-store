import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const co = fs.readFileSync('app/(store)/checkout/page.js', 'utf8');
test('the pending order is remembered before the customer is sent to Paystack', () => {
  assert.match(co, /localStorage\.setItem\('ths_pending_order'/);
});
test('returning to checkout shows the open order with a way back to payment', () => {
  assert.match(co, /Your order is still open\./);
  assert.match(co, /Go back to payment page/);
});
