import { handleCors } from './cors.js';

export function subscriptionCheckoutDisabled(req: any, res: any) {
  res.setHeader('Allow', 'POST, OPTIONS');
  if (handleCors(req, res)) return;
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  res.status(410).json({ error: 'Subscriptions are currently unavailable.' });
}
