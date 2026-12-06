import { geocode, reverseCity } from '@/lib/maps';

const KEY = 'tc:myloc';
const MAX_AGE_MS = 30 * 60 * 1000;

export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function readCached() {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(KEY) || 'null');
    if (v && Date.now() - v.at < MAX_AGE_MS) return v.loc;
  } catch {
    // ignore
  }
  return null;
}
function saveCached(loc) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), loc }));
  } catch {
    // ignore
  }
}

function gps() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return reject(new Error('no-gps'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(e),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000 }
    );
  });
}

// Pehle GPS, na mile to profile ka shehar. Kuch bhi na mile to null.
// Return: { lat, lon, label, source: 'gps' | 'city' } ya null
export async function getMyLocation(profileCity, { force = false } = {}) {
  if (!force) {
    const hit = readCached();
    if (hit) return hit;
  }
  try {
    const p = await gps();
    let label = '';
    try {
      label = await reverseCity(p.lat, p.lon);
    } catch {
      // naam na mile to koi baat nahi
    }
    const loc = { ...p, label: label || 'Aapki location', source: 'gps' };
    saveCached(loc);
    return loc;
  } catch {
    // GPS band ya permission nahi
  }
  if (profileCity && profileCity.trim()) {
    try {
      const c = await geocode(`${profileCity.trim()}, India`);
      if (c) {
        const loc = { ...c, label: profileCity.trim(), source: 'city' };
        saveCached(loc);
        return loc;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Item ki distance (km). Coordinates na ho to shehar ka naam match karke 0, warna Infinity.
export function distanceFor(me, lat, lon, cityName) {
  if (!me) return Infinity;
  if (typeof lat === 'number' && typeof lon === 'number') return distanceKm(me, { lat, lon });
  const a = norm(cityName);
  const b = norm(me.label);
  if (a && b && (a.includes(b) || b.includes(a))) return 0;
  return Infinity;
}

export function sortByNearest(list, me, getters) {
  return list
    .map((x) => ({ x, d: distanceFor(me, getters.lat(x), getters.lon(x), getters.city(x)) }))
    .sort((p, q) => {
      if (p.d === q.d) return new Date(getters.created(q.x)) - new Date(getters.created(p.x));
      return p.d - q.d;
    });
}

// tx (translator) de to text us language me aata hai
export function distanceText(d, tx) {
  if (!Number.isFinite(d)) return '';
  const t = tx || ((k, a) => (a ? k.replace(/\{(\d+)\}/g, (m, i) => a[Number(i)]) : k));
  if (d < 1) return t('Aapki location par');
  return t('~{0} km door', [Math.round(d)]);
}

// Ek baar ki GPS position (8 second me na mile to null)
export function getPositionOnce(timeout = 8000) {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout, maximumAge: 5 * 60 * 1000 }
    );
  });
}
