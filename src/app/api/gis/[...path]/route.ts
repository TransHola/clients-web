import { NextRequest, NextResponse } from 'next/server';

const GIS_INTERNAL_URL = process.env.GIS_INTERNAL_URL || 'http://gis-engine:4000/api/v1/gis';

const COUNTRY_DEFAULT_HUBS: Record<string, { country: string; city: string; lat: number; lon: number; distanceUnit: 'km' | 'mi' }> = {
  AE: { country: 'United Arab Emirates', city: 'Dubai', lat: 25.2048, lon: 55.2708, distanceUnit: 'km' },
  SA: { country: 'Saudi Arabia', city: 'Riyadh', lat: 24.7136, lon: 46.6753, distanceUnit: 'km' },
  QA: { country: 'Qatar', city: 'Doha', lat: 25.2854, lon: 51.5310, distanceUnit: 'km' },
  KW: { country: 'Kuwait', city: 'Kuwait City', lat: 29.3759, lon: 47.9774, distanceUnit: 'km' },
  BH: { country: 'Bahrain', city: 'Manama', lat: 26.2285, lon: 50.5860, distanceUnit: 'km' },
  OM: { country: 'Oman', city: 'Muscat', lat: 23.5880, lon: 58.3829, distanceUnit: 'km' },
  MA: { country: 'Morocco', city: 'Casablanca', lat: 33.5731, lon: -7.5898, distanceUnit: 'km' },
  ES: { country: 'Spain', city: 'Madrid', lat: 40.4168, lon: -3.7038, distanceUnit: 'km' },
  FR: { country: 'France', city: 'Paris', lat: 48.8566, lon: 2.3522, distanceUnit: 'km' },
  GB: { country: 'United Kingdom', city: 'London', lat: 51.5074, lon: -0.1278, distanceUnit: 'mi' },
  DE: { country: 'Germany', city: 'Frankfurt', lat: 50.1109, lon: 8.6821, distanceUnit: 'km' },
  IT: { country: 'Italy', city: 'Milan', lat: 45.4642, lon: 9.1900, distanceUnit: 'km' },
  CH: { country: 'Switzerland', city: 'Geneva', lat: 46.2044, lon: 6.1432, distanceUnit: 'km' },
  NL: { country: 'Netherlands', city: 'Amsterdam', lat: 52.3676, lon: 4.9041, distanceUnit: 'km' },
  PT: { country: 'Portugal', city: 'Lisbon', lat: 38.7223, lon: -9.1393, distanceUnit: 'km' },
  TR: { country: 'Turkey', city: 'Istanbul', lat: 41.0082, lon: 28.9784, distanceUnit: 'km' },
  EG: { country: 'Egypt', city: 'Cairo', lat: 30.0444, lon: 31.2357, distanceUnit: 'km' },
  US: { country: 'United States', city: 'New York', lat: 40.7128, lon: -74.0060, distanceUnit: 'mi' },
  CA: { country: 'Canada', city: 'Toronto', lat: 43.6532, lon: -79.3832, distanceUnit: 'km' },
  SG: { country: 'Singapore', city: 'Singapore', lat: 1.3521, lon: 103.8198, distanceUnit: 'km' },
};

async function resolveEdgeFallbackContext(req: NextRequest) {
  const rawCountry = (
    req.headers.get('cf-ipcountry') ||
    req.headers.get('x-vercel-ip-country') ||
    req.headers.get('x-country-code') ||
    ''
  ).trim().toUpperCase();

  const cfCountry = rawCountry.length === 2 && rawCountry !== 'XX' && rawCountry !== 'T1' ? rawCountry : '';
  const cfCity = (req.headers.get('cf-ipcity') || req.headers.get('x-vercel-ip-city') || '').trim();
  const cfLat = parseFloat(req.headers.get('cf-iplatitude') || req.headers.get('x-vercel-ip-latitude') || '');
  const cfLon = parseFloat(req.headers.get('cf-iplongitude') || req.headers.get('x-vercel-ip-longitude') || '');

  if (cfCountry) {
    const hub = COUNTRY_DEFAULT_HUBS[cfCountry];
    return {
      countryCode: cfCountry,
      country: hub?.country || cfCountry,
      city: cfCity || hub?.city || 'Dubai',
      lat: !isNaN(cfLat) && cfLat !== 0 ? cfLat : (hub?.lat ?? 25.2048),
      lon: !isNaN(cfLon) && cfLon !== 0 ? cfLon : (hub?.lon ?? 55.2708),
      distanceUnit: hub?.distanceUnit || (cfCountry === 'US' || cfCountry === 'GB' ? 'mi' : 'km'),
      source: 'edge-headers',
    };
  }

  const forwarded = (req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '')
    .split(',')[0]
    .trim();
  const isPrivateIp =
    !forwarded ||
    forwarded === '::1' ||
    forwarded.startsWith('127.') ||
    forwarded.startsWith('10.') ||
    forwarded.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(forwarded);

  const lookupUrl = isPrivateIp ? 'https://ipwho.is/' : `https://ipwho.is/${encodeURIComponent(forwarded)}`;
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 1200);
  try {
    const res = await fetch(lookupUrl, { signal: ctrl.signal, cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data && data.success !== false && data.country_code) {
        const cc = String(data.country_code).toUpperCase();
        const hub = COUNTRY_DEFAULT_HUBS[cc];
        return {
          countryCode: cc,
          country: data.country || hub?.country || cc,
          city: data.city || hub?.city || 'Dubai',
          lat: typeof data.latitude === 'number' && !isNaN(data.latitude) ? data.latitude : (hub?.lat ?? 25.2048),
          lon: typeof data.longitude === 'number' && !isNaN(data.longitude) ? data.longitude : (hub?.lon ?? 55.2708),
          distanceUnit: hub?.distanceUnit || (cc === 'US' || cc === 'GB' ? 'mi' : 'km'),
          source: 'server-ip-geo',
        };
      }
    }
  } catch {
    // Graceful fallback handled by client timezone/IP resolver
  } finally {
    clearTimeout(tid);
  }

  return null;
}

function forwardGeoHeaders(req: NextRequest): Record<string, string> {
  const headers: Record<string, string> = {
    'Accept': 'application/json',
  };
  const passThrough = [
    'content-type',
    'cf-ipcountry',
    'cf-ipcity',
    'cf-iplatitude',
    'cf-iplongitude',
    'cf-connecting-ip',
    'x-forwarded-for',
    'x-real-ip',
    'x-vercel-ip-country',
    'x-country-code',
  ];
  for (const h of passThrough) {
    const val = req.headers.get(h);
    if (val) headers[h] = val;
  }
  return headers;
}

function decodePolyline5ToGeoJsonCoords(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let b = 0;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index <= encoded.length);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index <= encoded.length);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    const dLat = lat / 1e5;
    const dLon = lng / 1e5;
    if (Number.isFinite(dLat) && Number.isFinite(dLon)) {
      coords.push([dLon, dLat]);
    }
  }
  return coords;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const subPath = (path || []).join('/');
  const search = req.nextUrl.search || '';
  const wantsGeoJson = req.nextUrl.searchParams.get('geometries') === 'geojson';
  const targetUrl = `${GIS_INTERNAL_URL}/${subPath}${search}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2400);
  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: forwardGeoHeaders(req),
      signal: ctrl.signal,
      cache: 'no-store',
    });
    if (upstream.ok) {
      const data = await upstream.json();
      if (wantsGeoJson && Array.isArray(data?.routes)) {
        for (const r of data.routes) {
          if (typeof r?.geometry === 'string' && r.geometry.length >= 2) {
            r.geometry = {
              type: 'LineString',
              coordinates: decodePolyline5ToGeoJsonCoords(r.geometry),
            };
          }
        }
      }
      return NextResponse.json(data, { status: upstream.status });
    }
    if (subPath === 'context') {
      const edgeFallback = await resolveEdgeFallbackContext(req);
      if (edgeFallback) return NextResponse.json(edgeFallback, { status: 200 });
    }
    const errData = await upstream.json().catch(() => ({ error: 'Upstream GIS error' }));
    return NextResponse.json(errData, { status: upstream.status });
  } catch {
    if (subPath === 'context') {
      const edgeFallback = await resolveEdgeFallbackContext(req);
      if (edgeFallback) return NextResponse.json(edgeFallback, { status: 200 });
    }
    return NextResponse.json(
      { error: 'GIS ML Engine unreachable', fallback: true },
      { status: 503 }
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const subPath = (path || []).join('/');
  const targetUrl = `${GIS_INTERNAL_URL}/${subPath}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2400);
  try {
    const body = await req.text();
    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        ...forwardGeoHeaders(req),
        'Content-Type': 'application/json',
      },
      body,
      signal: ctrl.signal,
    });
    const data = await upstream.json();
    return NextResponse.json(data, { status: upstream.status });
  } catch {
    return NextResponse.json({ ok: false, fallback: true }, { status: 202 });
  } finally {
    clearTimeout(timer);
  }
}

