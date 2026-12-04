'use client';
import { FormSkeleton } from '@/components/Skeletons';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import AreaInput from '@/components/AreaInput';
import { STATES, areasFor } from '@/lib/ng-areas.js';
import { LAGOS_LGAS } from '@/lib/shipping-core.js';
import ProductArt from '@/components/ProductArt';
import Icon from '@/components/Icon';
import { useCart } from '@/components/CartProvider';
import FestiveStep from '@/components/FestiveStep.js';
import { useCartLines, totalsFor } from '@/components/useCartLines';
import { useSettings } from '@/components/SettingsProvider';
import { naira } from '@/lib/format.js';


// Reads the order saved before the customer was sent to Paystack. Forgets it once it is paid, cancelled or failed.
async function waitingFromStorage() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('ths_pending_order') || 'null'); } catch {}
  if (!saved || !saved.reference) return null;
  if (Date.now() - saved.at > 72 * 3600 * 1000) { localStorage.removeItem('ths_pending_order'); return null; }
  let d = null;
  try { d = await (await fetch('/api/orders/status?reference=' + encodeURIComponent(saved.reference))).json(); } catch { d = null; }
  if (d && (d.payment_status === 'paid' || d.payment_status === 'failed' || d.status === 'cancelled' || d.error)) { localStorage.removeItem('ths_pending_order'); return null; }
  const link = (d && d.payment_url) || saved.payment_url || null;
  return link ? { ...saved, payment_url: link } : null;
}

export default function Checkout() {
  const router = useRouter();
  const { cart, clear, toast } = useCart();
  const { lines, loading } = useCartLines();
  const { delivery, store } = useSettings();
  const [step, setStep] = useState(1);
  // An order sent to Paystack but not yet paid stays open. Going back here shows it, with a way back to payment.
  // Runs on first load AND when the browser restores this page from history (PC restores it without reloading).
  const [waiting, setWaiting] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  // Cancels the unpaid order and returns its stock. Same rules as the cancel on the track-order page.
  async function cancelWaiting() {
    if (!waiting || cancelling) return;
    if (!window.confirm('Cancel this order?')) return;
    setCancelling(true);
    try {
      const r = await fetch('/api/orders/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_number: waiting.order_number, phone: waiting.phone || '' }) });
      const data = await r.json().catch(() => ({}));
      if (r.ok) { localStorage.removeItem('ths_pending_order'); setWaiting(null); toast('Order cancelled.'); }
      else toast(data.error || 'We could not cancel this order. Please message us on WhatsApp.');
    } catch { toast('Network error. Please try again.'); }
    setCancelling(false);
  }
  useEffect(() => {
    const checkWaiting = () => waitingFromStorage().then((w) => setWaiting(w));
    checkWaiting();
    const onShow = (e) => { if (e.persisted) { setBusy(false); checkWaiting(); } };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const [promo, setPromo] = useState(null);
  const [method, setMethod] = useState('delivery');   // 'delivery' or 'pickup'
  const [d, setD] = useState({ name: '', email: '', phone: '', state: 'Lagos', city: '', address: '', landmark: '', notes: '' });
  const [lga, setLga] = useState('');        // Lagos local government (required for Lagos)
  const [opts, setOpts] = useState(null);     // delivery options the server offers for this address
  const [pick, setPick] = useState('');       // the option the customer chose

  useEffect(() => { try { setPromo(JSON.parse(localStorage.getItem('ths_promo') || 'null')); } catch {} }, []);
  useEffect(() => {
    if (method !== 'delivery') { setOpts(null); setPick(''); return; }
    if (d.state === 'Lagos' && !lga) { setOpts(null); setPick(''); return; }
    const q = new URLSearchParams({ state: d.state, lga: d.state === 'Lagos' ? lga : '', address: [d.address, d.city, d.landmark].filter(Boolean).join(' ') });
    const id = setTimeout(() => {
      fetch('/api/shipping/options?' + q.toString()).then((r) => r.json()).then((o) => { if (o.error) { setOpts(null); return; } setOpts(o); setPick(o.recommended || ''); }).catch(() => setOpts(null));
    }, 300);
    return () => clearTimeout(id);
  }, [method, d.state, lga, d.city, d.address, d.landmark]);
  const set = (k) => (e) => { setD({ ...d, [k]: e.target.value }); if (err[k]) setErr({ ...err, [k]: undefined }); };
  const chosen = opts && method === 'delivery' ? opts.options.find((o) => o.id === pick) : null;
  const shipping = chosen && chosen.priced ? { fee: chosen.fee, freeEligible: d.state === 'Lagos' && (chosen.type === 'lga' || chosen.type === 'area') } : null;
  const t = totalsFor(lines, promo, d.state === 'Lagos' ? 'lagos' : 'other', delivery, method, shipping);

  const validate = (s) => {
    const e = {};
    if (s === 1) {
      if (d.name.trim().length < 3) e.name = 'Enter your full name';
      if (!/^\S+@\S+\.\S+$/.test(d.email)) e.email = 'Enter a valid email address';
      if (d.phone.replace(/\D/g, '').length < 10) e.phone = 'Enter a valid phone number';
    }
    if (s === 2 && method === 'delivery') {
      if (!d.city.trim()) e.city = 'Enter your city or area';
      if (!d.address.trim()) e.address = 'Enter your street address';
      if (d.state === 'Lagos' && !lga) e.lga = 'Choose your local government';
      if (opts && opts.mismatch) e.ship = 'Please correct your local government';
      else if (!pick) e.ship = 'Choose a delivery option';
    }
    return e;
  };
  const next = () => { const e = validate(step); setErr(e); if (!Object.keys(e).length) { setStep(step + 1); window.scrollTo({ top: 0, behavior: 'smooth' }); } };
  const goto = (s) => { for (let i = 1; i < s; i++) { const e = validate(i); if (Object.keys(e).length) { setErr(e); setStep(i); return; } } setErr({}); setStep(s); };

  async function place() {
    for (const s of [1, 2]) { const e = validate(s); if (Object.keys(e).length) { setErr(e); setStep(s); toast('Please complete the highlighted fields'); return; } }
    setBusy(true);
    try {
      const r = await fetch('/api/paystack/initialize', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((c) => ({ product_id: c.id, qty: c.qty })),
          customer: { name: d.name, email: d.email, phone: d.phone },
          delivery_method: method,
          lga: d.state === 'Lagos' ? lga : '',
          shipping_option: method === 'delivery' ? pick : '',
          address: method === 'pickup' ? {} : { state: d.state, city: d.city, address: d.address, landmark: d.landmark, notes: d.notes },
          discount_code: promo?.code || '',
          expected_total: t.total,        // the server refuses to charge a different amount than the one shown here
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.status === 503 && data.demo) {
        // No payment backend connected yet: show a demo confirmation so the flow can be reviewed.
        const order = { number: 'DEMO-' + String(Date.now()).slice(-6), total: t.total, name: d.name, state: d.state, city: d.city, address: d.address, items: lines.map((l) => ({ name: l.p.name, qty: l.qty, price: l.p.price })) };
        sessionStorage.setItem('ths_demo_order', JSON.stringify(order));
        clear(); router.push('/order/confirmation?demo=1'); return;
      }
      if (r.status === 409 && (data.code === 'PRICE_CHANGED' || data.code === 'PROMO_INVALID')) { toast(data.error); setBusy(false); setTimeout(() => window.location.reload(), 2500); return; }
      if (!r.ok) { toast(data.error || 'We could not place your order'); setBusy(false); return; }
      localStorage.setItem('ths_pending_order', JSON.stringify({ reference: data.reference, order_number: data.order_number, phone: d.phone, payment_url: data.authorization_url, at: Date.now() }));
      window.location.href = data.authorization_url; // Paystack's hosted payment page. The bag is cleared once payment is confirmed.
    } catch { toast('Network error. Please try again.'); setBusy(false); }
  }

  const field = (k, label, type = 'text', ph = '') => (
    <div className="fld"><label className="f" htmlFor={`c_${k}`}>{label}</label>
      <input id={`c_${k}`} className={`inp ${err[k] ? 'bad' : ''}`} type={type} value={d[k]} onChange={set(k)} placeholder={ph} autoComplete={k} />
      {err[k] && <span className="err">{err[k]}</span>}</div>
  );

  if (loading) return <FormSkeleton />;
  if (!lines.length) return <div className="container"><div className="empty" style={{ padding: '110px 0' }}><h3>Your bag is empty</h3><p>Add something to your bag before checking out.</p><Link className="btn" href="/shop">Continue shopping</Link></div></div>;

  const summary = (
    <>
      <h3 style={{ marginBottom: 12 }}>Order summary</h3>
      {lines.map(({ p, qty }) => (
        <div key={p.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '8px 0' }}>
          <div className="media" style={{ width: 54, flexShrink: 0, borderRadius: 10 }}><ProductArt product={p} /></div>
          <div style={{ flex: 1, fontSize: 14, lineHeight: 1.3 }}>{p.name}<br /><span className="mut sm">Qty {qty}</span></div>
          <b style={{ fontSize: 14 }}>{naira(p.price * qty)}</b>
        </div>
      ))}
      <div style={{ borderTop: '1px solid var(--pm)', marginTop: 10, paddingTop: 8 }}>
        <div className="r"><span>Subtotal</span><span>{naira(t.subtotal)}</span></div>
        <div className="r"><span>{method === 'pickup' ? 'Store pickup' : 'Delivery'}</span><span>{t.delivery ? naira(t.delivery) : 'Free'}</span></div>
        {t.discount > 0 && <div className="r" style={{ color: 'var(--ok)' }}><span>Discount ({t.discountCode})</span><span>-{naira(t.discount)}</span></div>}
        <div className="r tot"><span>Total</span><span>{naira(t.total)}</span></div>
      </div>
      <p className="sm mut" style={{ marginTop: 12, display: 'flex', gap: 6, alignItems: 'center' }}><Icon n="lock" s={14} /> Secure checkout</p>
    </>
  );

  return (
    <>
      
      <div className="ph"><div className="container"><h1>Checkout</h1><p>Secure checkout, powered by Paystack</p><div className="pg-track"><img src="/icons/checkout.png" alt="" /></div></div></div>
      <div className="container"><div className="two">
        <div>
          <details className="sum ck-m"><summary style={{ cursor: 'pointer', fontWeight: 600 }}>Order summary · {naira(t.total)} <span className="mut sm">(tap to view)</span></summary><div style={{ marginTop: 14 }}>{summary}</div></details>
          <div className="steps">
            {['Details', 'Delivery', 'Payment'].map((l, i) => (
              <button key={l} className={step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''} onClick={() => goto(i + 1)}><b>{step > i + 1 ? <Icon n="check" s={13} /> : i + 1}</b><span>{l}</span></button>
            ))}
          </div>
          <div className="box">
            {step === 1 && <>
              <FestiveStep kind="contact" />
              <h3 style={{ marginBottom: 18 }}>Customer details</h3>
              {field('name', 'Full name', 'text', 'e.g. Amaka Okafor')}{field('email', 'Email', 'email', 'you@example.com')}{field('phone', 'Phone', 'tel', '0801 234 5678')}
              <button className="btn" onClick={next}>Continue to delivery</button>
            </>}
            {step === 2 && <>
              <FestiveStep kind="delivery" />
              <h3 style={{ marginBottom: 14 }}>How would you like to receive your order?</h3>
              <label className="pay" style={{ marginBottom: 10 }}><input type="radio" name="dm" checked={method === 'delivery'} onChange={() => { setMethod('delivery'); setErr({}); }} /><span><b>Door delivery</b><small>We deliver to your address. The fee depends on your state.</small></span></label>
              <label className="pay" style={{ marginBottom: 20 }}><input type="radio" name="dm" checked={method === 'pickup'} onChange={() => { setMethod('pickup'); setErr({}); }} /><span><b>Store pickup</b><small>Free. Ready within 48 hours. You will receive an email from us once ready.</small></span></label>
              {method === 'pickup' && <div className="box" style={{ background: 'var(--ps)', marginBottom: 20 }}><b>Collect from</b><p className="sm" style={{ marginTop: 6 }}>{store?.address}</p><p className="sm mut" style={{ marginTop: 8 }}>You still pay online now. We will email you a pickup code when your order is ready.</p></div>}
              {method === 'delivery' && (<>
              <div className="fld"><label className="f" htmlFor="c_state">State</label><select id="c_state" className="sel" value={d.state} onChange={set('state')}>{STATES.map((s) => <option key={s}>{s}</option>)}</select></div>
              {d.state === 'Lagos' && (<div className="fld"><label className="f" htmlFor="c_lga">Local government</label><select id="c_lga" className={`sel ${err.lga ? 'bad' : ''}`} value={lga} onChange={(e) => { setLga(e.target.value); setErr((p) => ({ ...p, lga: undefined })); }}><option value="">Choose your local government</option>{LAGOS_LGAS.map((n) => <option key={n} value={n}>{n}</option>)}</select>{err.lga && <span className="err">{err.lga}</span>}</div>)}
              <div className="row2"><AreaInput id="c_city" label="City / Area" value={d.city} suggestions={areasFor(d.state)} stateKey={d.state} error={err.city} onChange={(v) => { setD((p) => ({ ...p, city: v })); setErr((p) => (p.city ? { ...p, city: undefined } : p)); }} />{field('landmark', 'Apartment / Landmark')}</div>
              {field('address', 'Street address')}
              <div className="fld"><label className="f" htmlFor="c_notes">Delivery notes (optional)</label><textarea id="c_notes" className="inp" rows={3} value={d.notes} onChange={set('notes')} /></div>
              </>)}
              {method === 'delivery' && opts && opts.mismatch && (<div className="box" style={{ background: '#fff4e0', marginBottom: 12 }}><b>Please check your local government</b><p className="sm" style={{ marginTop: 6 }}>This address is in {opts.mismatch.correct_lga}, not {opts.mismatch.chosen_lga}. Please choose {opts.mismatch.correct_lga}.</p></div>)}
              {method === 'delivery' && opts && !opts.mismatch && opts.options.length > 0 && (<div className="fld"><span className="f">Delivery option</span>{opts.options.map((o) => (<label key={o.id} className="pay" style={{ marginBottom: 8 }}><input type="radio" name="ship" checked={pick === o.id} disabled={!o.priced} onChange={() => { setPick(o.id); setErr((p) => ({ ...p, ship: undefined })); }} /><span><b>{o.label}{o.id === opts.recommended ? ' · recommended' : ''}</b><small>{o.priced ? naira(o.fee) : 'Price not set yet'}</small></span></label>))}{err.ship && <span className="err">{err.ship}</span>}</div>)}
              {method === 'delivery' && err.ship && (!opts || opts.mismatch || !opts.options.length) && <span className="err">{err.ship}</span>}
              <div style={{ display: 'flex', gap: 10 }}><button className="btn ghost" onClick={() => setStep(1)}>Back</button><button className="btn" onClick={next}>Continue to payment</button></div>
            </>}
            {step === 3 && <>
              <FestiveStep kind="payment" />
              <h3 style={{ marginBottom: 18 }}>Payment</h3>
                            <p className="sm mut" style={{ margin: '12px 0' }}>By paying you agree to our <Link href="/terms" target="_blank">Terms of Sale</Link> and <Link href="/privacy" target="_blank">Privacy Policy</Link>.</p>
              <div style={{ display: 'flex', gap: 10 }}><button className="btn ghost" onClick={() => setStep(2)}>Back</button><button className="btn" onClick={place} disabled={busy}>{busy ? 'Please wait…' : `Pay ${naira(t.total)}`}</button></div>
            </>}
          </div>
          {waiting && (
        <div role="status" style={{ maxWidth: 720, margin: '20px auto', padding: '20px 22px', borderRadius: 16, background: '#B42318', color: '#fff', boxShadow: '0 10px 30px rgba(180,35,24,.22)', textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 2 }}>Your order is still open.</div><div style={{ fontSize: 13, opacity: 0.9, marginBottom: 12 }}>Order {waiting.order_number}</div>
          <a href={waiting.payment_url} style={{ display: 'inline-block', background: '#fff', color: '#B42318', padding: '10px 18px', borderRadius: 999, fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>Go back to payment page</a>
          <div style={{ marginTop: 10 }}>
            <button type="button" onClick={cancelWaiting} disabled={cancelling} style={{ background: 'transparent', color: '#fff', border: '1.5px solid #fff', padding: '5px 14px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{cancelling ? 'Cancelling…' : 'Cancel order and return stock'}</button>
          </div>
        </div>
          )}
        </div>
        <aside className="sum ck-d">{summary}</aside>
      </div></div>
    </>
  );
}
