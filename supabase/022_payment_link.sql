-- PAYMENT LINK ON THE ORDER (migration 022). Run once in the SHOP project, SQL Editor. Safe to re-run.
-- Stores the Paystack payment page for an order, so a customer can go back to it while the order is still open.
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_url text;
