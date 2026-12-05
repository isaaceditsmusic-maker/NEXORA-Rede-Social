import { Router } from 'express';
import { requireAuth, AuthenticatedRequest } from './auth.ts';

export const paymentsRouter = Router();

paymentsRouter.get('/status', requireAuth, (_req: AuthenticatedRequest, res) => {
  const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.trim().length > 0);
  res.json({
    provider: 'stripe',
    configured: stripeConfigured,
    supportedCurrencies: ['EUR', 'USD', 'GBP', 'BRL'],
    requiredEnvVars: stripeConfigured ? [] : ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
    message: stripeConfigured
      ? 'Stripe Checkout & Payouts ready.'
      : 'Commercial payment gateway awaiting STRIPE_SECRET_KEY configuration in Settings > Secrets.',
  });
});

paymentsRouter.post('/checkout-session', requireAuth, async (req: AuthenticatedRequest, res) => {
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeKey) {
    return res.status(503).json({
      configured: false,
      error: 'Payment gateway not yet configured. Add STRIPE_SECRET_KEY in Settings > Secrets to activate live card checkout.',
      requiredEnvVar: 'STRIPE_SECRET_KEY',
    });
  }

  const { productTitle, amountCents, currency, orderId } = req.body ?? {};
  if (typeof productTitle !== 'string' || typeof amountCents !== 'number' || amountCents < 50) {
    return res.status(400).json({ error: 'Invalid checkout item or amount.' });
  }

  const curr = typeof currency === 'string' ? currency.toLowerCase() : 'eur';
  const appUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
    ? process.env.APP_URL
    : `${req.protocol}://${req.get('host')}`;

  try {
    const params = new URLSearchParams();
    params.append('mode', 'payment');
    params.append('success_url', `${appUrl}/?checkout=success&orderId=${encodeURIComponent(String(orderId || ''))}`);
    params.append('cancel_url', `${appUrl}/?checkout=cancelled&orderId=${encodeURIComponent(String(orderId || ''))}`);
    params.append('line_items[0][price_data][currency]', curr);
    params.append('line_items[0][price_data][product_data][name]', productTitle.slice(0, 120));
    params.append('line_items[0][price_data][unit_amount]', String(Math.round(amountCents)));
    params.append('line_items[0][quantity]', '1');

    const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    const data = await stripeRes.json();
    if (!stripeRes.ok) {
      return res.status(502).json({ error: data?.error?.message || 'Stripe session creation failed.' });
    }

    res.json({ configured: true, checkoutUrl: data.url, sessionId: data.id });
  } catch (err) {
    console.error('Stripe checkout error:', err);
    res.status(502).json({ error: 'Unable to reach Stripe API.' });
  }
});
