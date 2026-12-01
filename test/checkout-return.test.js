import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const co = fs.readFileSync('app/(store)/checkout/page.js', 'utf8');
const cf = fs.readFileSync('app/(store)/order/confirmation/page.js', 'utf8');
test('the order is remembered before the customer is sent to Paystack', () => {
  assert.match(co, /localStorage\.setItem\('ths_pending_order'/);
});
test('returning to checkout shows the open order with a way back to payment', () => {
  assert.match(co, /waiting for payment/);
  assert.match(co, /Go back to payment page/);
});
test('the saved order is forgotten once it is paid', () => {
  assert.match(cf, /localStorage\.removeItem\('ths_pending_order'\)/);
});
