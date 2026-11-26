// geo.js — the delivery-radius check.
//
// The nursery's own position comes from NURSERY_LAT / NURSERY_LNG in
// backend/.env. A customer's position is either the phone/browser GPS
// ("Use my current location") or found from the typed address with
// OpenStreetMap's free Nominatim service. When NURSERY_LAT/LNG are empty the
// check is switched off and every address is accepted.

const env = key => (process.env[key] ?? '').trim();

function numberOrNull(v) {
  const n = Number(v);
  return v !== '' && v != null && Number.isFinite(n) ? n : null;
}

export function deliverySettings() {
  const lat = numberOrNull(env('NURSERY_LAT'));
  const lng = numberOrNull(env('NURSERY_LNG'));
  const radiusKm = numberOrNull(env('DELIVERY_RADIUS_KM')) ?? 40;
  const enabled  = lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return { enabled, base: enabled ? { lat, lng } : null, radiusKm };
}

/** Straight-line ("as the crow flies") distance in km. */
export function haversineKm(a, b) {
  const R = 6371;
  const rad = d => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** A {lat,lng} sent by the app/browser GPS, or null if it is not a real position. */
export function cleanPoint(p) {
  const lat = numberOrNull(p?.lat);
  const lng = numberOrNull(p?.lng);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

// ── Address → position (OpenStreetMap Nominatim) ─────────────────────────────
// Nominatim asks for at most 1 request per second and an identifying
// User-Agent; results are cached so the same address is looked up once.
const NOMINATIM = (env('GEOCODER_URL') || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
const cache = new Map();
let lastCall = 0;
let queue = Promise.resolve();

// Run lookups one after another, at least 1.1 s apart
function throttled(fn) {
  const run = queue.then(async () => {
    const wait = lastCall + 1100 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    lastCall = Date.now();
    return fn();
  });
  queue = run.catch(() => {});
  return run;
}

async function nominatim(params) {
  const key = JSON.stringify(params);
  if (cache.has(key)) return cache.get(key);
  const point = await throttled(() => lookup(params));
  if (cache.size > 500) cache.clear();
  cache.set(key, point);
  return point;
}

async function lookup(params) {

  const url = new URL(`${NOMINATIM}/search`);
  for (const [k, v] of Object.entries({ format: 'jsonv2', limit: '1', countrycodes: 'in', ...params })) url.searchParams.set(k, v);
  if (env('GEOCODER_EMAIL')) url.searchParams.set('email', env('GEOCODER_EMAIL'));

  const res = await fetch(url, {
    headers: { 'User-Agent': 'PushpayanNursery/1.0 (delivery radius check)', 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Map lookup failed (${res.status})`);
  const [hit] = await res.json();
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
}

/**
 * Find an Indian delivery address on the map. Tries the PIN code first (most
 * reliable for Indian addresses), then the full address, then the city.
 * Returns { lat, lng, source } or null.
 */
export async function geocodeAddress(address) {
  const s = k => String(address?.[k] ?? '').trim();
  const zip = s('zip').replace(/\s/g, '');
  const attempts = [];
  if (/^\d{6}$/.test(zip)) attempts.push(['pin code', { postalcode: zip, country: 'India' }]);
  attempts.push(['address', { q: [s('line1'), s('city'), s('state'), zip, 'India'].filter(Boolean).join(', ') }]);
  if (s('city')) attempts.push(['city', { q: [s('city'), s('state'), 'India'].filter(Boolean).join(', ') }]);

  for (const [source, params] of attempts) {
    const point = await nominatim(params);
    if (point) return { ...point, source };
  }
  return null;
}

/**
 * Decide whether we deliver to this address.
 * @returns {{ checked: boolean, ok: boolean, distanceKm: number|null, radiusKm: number,
 *             point: {lat,lng}|null, source: string|null, message: string }}
 */
export async function checkDelivery({ address, location }) {
  const { enabled, base, radiusKm } = deliverySettings();
  if (!enabled) return { checked: false, ok: true, distanceKm: null, radiusKm, point: cleanPoint(location), source: null, message: '' };

  let point = cleanPoint(location);
  let source = point ? 'your location' : null;
  if (!point) {
    try {
      const found = await geocodeAddress(address);
      if (found) { point = { lat: found.lat, lng: found.lng }; source = found.source; }
    } catch (err) {
      console.warn('⚠️  Address lookup failed:', err.message);
      return { checked: true, ok: false, distanceKm: null, radiusKm, point: null, source: null,
        message: 'We could not check your address right now. Tap "Use my current location" or try again in a minute.' };
    }
  }
  if (!point) {
    return { checked: true, ok: false, distanceKm: null, radiusKm, point: null, source: null,
      message: 'We could not find this address on the map. Check the PIN code, or tap "Use my current location".' };
  }

  const distanceKm = Math.round(haversineKm(base, point) * 10) / 10;
  const ok = distanceKm <= radiusKm;
  return {
    checked: true, ok, distanceKm, radiusKm, point, source,
    message: ok
      ? `We deliver here: about ${distanceKm} km from Pushpayan Nursery.`
      : `Sorry, delivery is not available here. We deliver only within ${radiusKm} km of Pushpayan Nursery, and this address is about ${distanceKm} km away.`,
  };
}
