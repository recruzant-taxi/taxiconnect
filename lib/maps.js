// Jagah dhundhna: pehle Ola Maps (server ke raaste), na chale to OpenStreetMap (Nominatim) backup.
// Map Google ka apna panel hai (components/RouteMap.js), km/samay Ola se (lib/olaRoute.js).
import { olaGeocode } from '@/lib/olaRoute';
const GEOCODE_URL = 'https://nominatim.openstreetmap.org/search';
const ROUTE_URL = 'https://router.project-osrm.org/route/v1/driving';

function cacheGet(key) {
  try {
    const v = window.localStorage.getItem(`tcmap:${key}`);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}
function cacheSet(key, value) {
  try {
    window.localStorage.setItem(`tcmap:${key}`, JSON.stringify(value));
  } catch {
    // storage full ya band hai, koi baat nahi
  }
}

// Nominatim ka niyam: 1 second me 1 se zyada request nahi
let lastCall = 0;
async function throttle() {
  const wait = Math.max(0, lastCall + 1100 - Date.now());
  lastCall = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
}

export async function geocode(place) {
  const ola = await olaGeocode(place);
  if (ola) return ola;
  const key = `g:${place.trim().toLowerCase()}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  await throttle();
  const url = `${GEOCODE_URL}?format=jsonv2&limit=1&countrycodes=in&q=${encodeURIComponent(place)}`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
  if (!res.ok) throw new Error('Place search service is not working right now.');
  const data = await res.json();
  if (!data.length) return null;
  const out = { lat: Number(data[0].lat), lon: Number(data[0].lon) };
  cacheSet(key, out);
  return out;
}

export async function getRoute(a, b) {
  const key = `r:${a.lat.toFixed(3)},${a.lon.toFixed(3)}:${b.lat.toFixed(3)},${b.lon.toFixed(3)}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const url = `${ROUTE_URL}/${a.lon},${a.lat};${b.lon},${b.lat}?overview=simplified&geometries=geojson`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Route service is not working right now.');
  const data = await res.json();
  const r = data.routes && data.routes[0];
  if (!r) throw new Error('No road route found between these two places.');
  const out = {
    km: r.distance / 1000,
    minutes: r.duration / 60,
    coords: r.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
  };
  cacheSet(key, out);
  return out;
}

export function googleMapsUrl(from, to) {
  const enc = encodeURIComponent;
  return `https://www.google.com/maps/dir/?api=1&origin=${enc(from)}&destination=${enc(to)}&travelmode=driving`;
}

// tx (translator) de to samay us language me aata hai
export function formatDuration(minutes, tx) {
  const t = tx || ((k, a) => (a ? k.replace(/\{(\d+)\}/g, (m, i) => a[Number(i)]) : k));
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? t('{0} hr {1} min', [h, m]) : t('{0} min', [m]);
}

// GPS coordinates se shehar ka naam (Market me "Aapki location" dikhane ke liye)
export async function reverseCity(lat, lon) {
  const key = `rv:${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cacheGet(key);
  if (hit) return hit.name;
  await throttle();
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${lat}&lon=${lon}`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
  if (!res.ok) return '';
  const data = await res.json();
  const a = data.address || {};
  const name = a.city || a.town || a.village || a.county || a.state_district || a.state || '';
  cacheSet(key, { name });
  return name;
}
