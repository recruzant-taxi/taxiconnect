// Ola Maps ke server-side helpers. API key sirf server par rehti hai (browser tak kabhi nahi jati).
// Use hota hai: app/api/route-km, app/api/geocode, app/api/places.
const BASE = 'https://api.olamaps.io';
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 800;

// Server ki yaad: wahi sawaal dobara aaye to Ola ko call nahi jati (free limit bachti hai)
const cache = new Map();
export function remember(key, value) {
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), value });
}
export function recall(key) {
  const hit = cache.get(key);
  return hit && Date.now() - hit.at < TTL_MS ? hit.value : null;
}

export const hasKey = () => Boolean(process.env.OLA_MAPS_API_KEY);

export function cleanText(s, max = 200) {
  return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

// India ke andar ki sahi coordinates (0,0 ya kachra reject)
export function okCoord(lat, lon) {
  const a = Number(lat);
  const b = Number(lon);
  return lat !== null && lat !== undefined && lon !== null && lon !== undefined &&
    Number.isFinite(a) && Number.isFinite(b) && a >= 5 && a <= 38 && b >= 67 && b <= 98;
}

export async function olaFetch(path, params, method = 'GET') {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('api_key', process.env.OLA_MAPS_API_KEY);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const res = await fetch(url, { method, headers: { 'X-Request-Id': crypto.randomUUID() }, signal: ctl.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const why = data.reason || data.message || data.error_message || (data.error && (data.error.message || data.error)) || '';
      const err = new Error(`Ola ${res.status}: ${String(why).slice(0, 200)}`.trim());
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// Shehar/pata ka naam -> coordinates. Na mile to null.
export async function geocode(place) {
  const key = `g:${place.toLowerCase()}`;
  const hit = recall(key);
  if (hit) return hit;
  const data = await olaFetch('/places/v1/geocode', { address: place });
  const list = Array.isArray(data.geocodingResults) ? data.geocodingResults : [];
  // Shehar/kasbe (locality) ko tarjeeh, warna pehla result
  const best = list.find((r) => Array.isArray(r.layer) && r.layer.includes('locality')) || list[0];
  const loc = best && best.geometry && best.geometry.location;
  if (!loc || !okCoord(loc.lat, loc.lng)) return null;
  const out = { lat: loc.lat, lon: loc.lng };
  remember(key, out);
  return out;
}

// Do points ke beech gaadi ka road km aur samay
function readLeg(data) {
  const leg = data.routes && data.routes[0] && data.routes[0].legs && data.routes[0].legs[0];
  if (!leg || typeof leg.distance !== 'number') return null;
  return { km: leg.distance / 1000, minutes: Number.isFinite(Number(leg.duration)) ? Number(leg.duration) / 60 : null };
}

export async function drive(a, b) {
  const params = {
    origin: `${a.lat},${a.lon}`,
    destination: `${b.lat},${b.lon}`,
    mode: 'driving', // saaf likha hai, taaki samay paidal ya cycle ka na aaye
    steps: 'false',
    overview: 'false',
    alternatives: 'false',
  };
  try {
    const full = readLeg(await olaFetch('/routing/v1/directions', params, 'POST'));
    if (full) return full;
  } catch (e) {
    if (e.status === 401 || e.status === 403) throw e;
  }
  // Poora Directions na chale to Basic se sirf km lo (uska samay bharosemand nahi, isliye minutes null)
  const { mode, ...basicParams } = params;
  const basic = readLeg(await olaFetch('/routing/v1/directions/basic', basicParams, 'POST'));
  return basic ? { km: basic.km, minutes: null } : null;
}

// "Roorkee, Uttarakhand, India" -> "Roorkee, Uttarakhand"; "Civil Lines, Roorkee, Uttarakhand, India" -> "Civil Lines, Roorkee"
export function shortName(description) {
  const parts = String(description || '')
    .replace(/,\s*India\s*$/i, '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.slice(0, 2).join(', ');
}

// Type karte waqt jagah ke suggestions (Google Maps jaise)
export async function autocomplete(input, bias) {
  const key = `a:${input.toLowerCase()}${bias ? `@${bias.lat.toFixed(1)},${bias.lon.toFixed(1)}` : ''}`;
  const hit = recall(key);
  if (hit) return hit;
  const params = { input };
  if (bias) params.location = `${bias.lat},${bias.lon}`;
  const data = await olaFetch('/places/v1/autocomplete', params);
  const list = data.predictions || data.results || [];
  const out = list
    .slice(0, 6)
    .map((p) => {
      const text = cleanText(p.description || '', 200);
      const sf = p.structured_formatting || {};
      const loc = p.geometry && p.geometry.location;
      const has = loc && okCoord(loc.lat, loc.lng);
      return {
        id: p.place_id || text,
        text,
        short: shortName(text),
        main: sf.main_text || text.split(',')[0],
        secondary: sf.secondary_text || text.split(',').slice(1).join(',').trim(),
        lat: has ? loc.lat : null,
        lon: has ? loc.lng : null,
      };
    })
    .filter((r) => r.text);
  remember(key, out);
  return out;
}
