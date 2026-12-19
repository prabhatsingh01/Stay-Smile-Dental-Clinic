import { config } from '../config.js';
import { db } from '../db/index.js';
import { getSetting } from './settings.js';

/**
 * Google rating and review count from the official Google Places API (New).
 *
 * - The API key is read from GOOGLE_PLACES_API_KEY on the server and is never sent to the browser.
 * - The clinic's Place ID comes from GOOGLE_PLACE_ID; if that is empty it is looked up once with Text Search
 *   (clinic name + address) and remembered.
 * - Results are cached in the settings table (key "google_rating", private) for GOOGLE_RATING_CACHE_HOURS (default 12).
 *   A daily cron also refreshes it. If Google fails, the last successful result keeps being shown.
 */

const KEY = 'google_rating';
const API = 'https://places.googleapis.com/v1';
let inflight = null;

export const googleConfigured = () => !!config.google.placesKey;

async function readCache() {
  const row = await db.one('SELECT value FROM settings WHERE key = $1', [KEY]);
  return row?.value || null;
}

async function writeCache(value) {
  await db.query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [KEY, JSON.stringify(value)],
  );
}

async function call(url, init) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message || `Google Places API responded ${res.status}`);
  return body;
}

async function resolvePlaceId(cached) {
  if (config.google.placeId) return config.google.placeId;
  if (cached?.placeId) return cached.placeId;
  const clinic = await getSetting('clinic');
  const body = await call(`${API}/places:searchText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': config.google.placesKey, 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress' },
    body: JSON.stringify({ textQuery: `${clinic.name}, ${clinic.mapQuery || clinic.address}`, regionCode: 'IN', pageSize: 1 }),
  });
  const id = body.places?.[0]?.id;
  if (!id) throw new Error('The clinic was not found on Google. Set GOOGLE_PLACE_ID.');
  return id;
}

/** Fetches fresh data from Google and stores it. Throws on failure (the cache is left untouched apart from the error note). */
export async function refreshGoogleRating() {
  if (!googleConfigured()) throw new Error('GOOGLE_PLACES_API_KEY is not set.');
  const cached = await readCache();
  try {
    const placeId = await resolvePlaceId(cached);
    const p = await call(`${API}/places/${encodeURIComponent(placeId)}`, {
      headers: { 'X-Goog-Api-Key': config.google.placesKey, 'X-Goog-FieldMask': 'id,displayName,rating,userRatingCount,googleMapsUri' },
    });
    if (typeof p.rating !== 'number') throw new Error('Google returned no rating for this place yet.');
    const value = {
      placeId: p.id || placeId,
      name: p.displayName?.text || null,
      rating: p.rating,
      count: p.userRatingCount ?? 0,
      url: p.googleMapsUri || null,
      fetchedAt: new Date().toISOString(),
      lastError: null,
      lastAttemptAt: new Date().toISOString(),
    };
    await writeCache(value);
    return value;
  } catch (err) {
    console.warn('[google-rating] refresh failed:', err.message);
    await writeCache({ ...(cached || {}), lastError: err.message.slice(0, 300), lastAttemptAt: new Date().toISOString() }).catch(() => {});
    throw err;
  }
}

/**
 * The rating the website shows. Returns the cached Google data, refreshing it in the background-safe way when stale.
 * Falls back to the last successful value, and only then to the rating entered in Settings (marked as not live).
 */
export async function getPublicRating() {
  let cached = await readCache();
  const stale = !cached?.fetchedAt || Date.now() - new Date(cached.fetchedAt).getTime() > config.google.cacheHours * 3600 * 1000;
  // Do not hammer Google after a failure: wait at least 15 minutes between attempts.
  const recentlyTried = cached?.lastAttemptAt && Date.now() - new Date(cached.lastAttemptAt).getTime() < 15 * 60 * 1000;
  if (googleConfigured() && stale && !recentlyTried) {
    inflight ||= refreshGoogleRating().finally(() => {
      inflight = null;
    });
    cached = await inflight.catch(() => readCache());
  }
  if (cached?.rating) {
    return { source: 'google', live: true, value: cached.rating, count: cached.count, url: cached.url, fetchedAt: cached.fetchedAt };
  }
  const manual = (await getSetting('clinic')).rating || {};
  if (!manual.value) return { source: 'none', live: false, value: null, count: null, url: null, fetchedAt: null };
  return { source: 'settings', live: false, value: manual.value, count: manual.count, url: manual.googleUrl || null, fetchedAt: null };
}

/** Admin view: configuration state and the last attempt. */
export async function ratingStatus() {
  const cached = await readCache();
  return {
    configured: googleConfigured(),
    placeIdSet: !!config.google.placeId,
    placeId: cached?.placeId || config.google.placeId || null,
    rating: cached?.rating ?? null,
    count: cached?.count ?? null,
    url: cached?.url || null,
    fetchedAt: cached?.fetchedAt || null,
    lastAttemptAt: cached?.lastAttemptAt || null,
    lastError: cached?.lastError || null,
    cacheHours: config.google.cacheHours,
  };
}
