import crypto from 'crypto';

export function hmacHex(secret, text) {
  return crypto.createHmac('sha256', secret).update(text).digest('hex');
}

export function safeEqualHex(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  if (x.length !== y.length || x.length === 0) return false;
  return crypto.timingSafeEqual(x, y);
}

// Checkout ke baad aaya signature sahi hai ya nahi
export function verifyCheckoutSignature({ orderId, paymentId, signature, keySecret }) {
  return safeEqualHex(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

// Webhook ka signature (poori raw body par)
export function verifyWebhookSignature({ rawBody, signature, webhookSecret }) {
  return safeEqualHex(hmacHex(webhookSecret, rawBody), signature);
}

export function basicAuthHeader(keyId, keySecret) {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}
