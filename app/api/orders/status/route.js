import 'server-only';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin.js';
import { rateLimit, getIp } from '@/lib/ratelimit.js';
import { settlePayment, isOurReference } from '@/lib/settlement.js';
import { dbConfigured } from '@/lib/config.js';

export const runtime = 'nodejs';

const read = (db, ref) => db.from('orders').select('order_number,payment_status,status,delivery_method').eq('paystack_reference', ref).maybeSingle();

// Used by the confirmation page. Returns no personal data; the reference is an unguessable id.
// Safety net: if the order is still unpaid, ask PAYSTACK (never the browser) whether it was paid, at most once every ~8 seconds
// per order. This covers a missed or delayed webhook. It uses the same settlement code as the webhook.
export async function GET(req) {
  if (!await rateLimit(`status:${getIp(req)}`, 60, 60_000)) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  const ref = new URL(req.url).searchParams.get('reference') || '';
  if (!isOurReference(ref) || !dbConfigured()) return NextResponse.json({ error: 'Not found' }, { status: 404 });     // demo mode has no orders to look up

  const db = supabaseAdmin();
  let { data } = await read(db, ref);
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  if (data.payment_status === 'unpaid' && await rateLimit(`verify:${ref}`, 1, 8000)) {
    try { await settlePayment(db, ref); } catch (e) { console.error('status fallback failed', e?.message || e); }
    ({ data } = await read(db, ref));
  }
  // The payment page is shown only while the order is still open for payment.
  const { data: pl } = await db.from('orders').select('payment_url').eq('paystack_reference', ref).maybeSingle();
  const link = pl && pl.payment_url;
  const open = data.payment_status === 'unpaid' && data.status !== 'cancelled' && !!link;
  return NextResponse.json(open ? { ...data, payment_url: link } : data);
}
