// Card par tap karte hi detail page par booking ki basic jaankari turant dikhane ke liye
const cache = new Map();

export function primeBooking(b) {
  if (b && b.id) cache.set(b.id, b);
}
export function getPrimed(id) {
  return cache.get(id);
}
