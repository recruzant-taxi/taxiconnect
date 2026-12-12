// Booking ka rate: fixed ya "best quotes". Driver ka quote chuna jaye to agreed_rate lagta hai.
export function placeholderRate(commission, maxPct) {
  const c = Number(commission) || 0;
  const p = Number(maxPct) || 20;
  return Math.max(1, Math.ceil((c * (100 - p)) / p));
}
export function isQuotes(b) {
  return b && b.rate_type === 'quotes' && (b.agreed_rate === null || b.agreed_rate === undefined);
}
export function effectiveRate(b) {
  return b.agreed_rate !== null && b.agreed_rate !== undefined ? Number(b.agreed_rate) : Number(b.driver_rate);
}
export function effectiveTotal(b) {
  return effectiveRate(b) + Number(b.commission || 0);
}
