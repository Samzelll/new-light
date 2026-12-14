import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface ReverseGeocodeResult {
  countryCode: string;
  countryName: string;
  region: string;
  locality: string;
  formattedArea: string;
}

interface V4AddressComponent {
  longText?: string;
  shortText?: string;
  types?: string[];
}

interface V4GeocodeResponse {
  results?: Array<{
    formattedAddress?: string;
    addressComponents?: V4AddressComponent[];
  }>;
  error?: {
    status?: string;
    message?: string;
  };
}

interface LegacyAddressComponent {
  long_name?: string;
  short_name?: string;
  types?: string[];
}

interface LegacyGeocodeResponse {
  status?: string;
  error_message?: string;
  results?: Array<{
    formatted_address?: string;
    address_components?: LegacyAddressComponent[];
  }>;
}

function getServerMapsApiKey(): string {
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

function parseV4Components(results: NonNullable<V4GeocodeResponse['results']>): ReverseGeocodeResult | null {
  let countryCode = '';
  let countryName = '';
  let admin1 = '';
  let locality = '';

  for (const res of results) {
    for (const comp of res.addressComponents || []) {
      const types = comp.types || [];
      if (!countryCode && types.includes('country')) {
        countryCode = (comp.shortText || '').toUpperCase().slice(0, 2);
        countryName = comp.longText || '';
      }
      if (!admin1 && types.includes('administrative_area_level_1')) {
        admin1 = comp.longText || '';
      }
      if (!locality && (types.includes('locality') || types.includes('administrative_area_level_2'))) {
        locality = comp.longText || '';
      }
    }
    if (countryCode && (admin1 || locality)) break;
  }

  if (!countryCode && !admin1 && !locality) return null;
  const region = admin1 || locality || '';
  const formattedArea = [region, countryName].filter(Boolean).join(', ');
  return { countryCode, countryName, region, locality, formattedArea };
}

function parseRestComponents(
  results: NonNullable<LegacyGeocodeResponse['results']>
): ReverseGeocodeResult | null {
  let countryCode = '';
  let countryName = '';
  let admin1 = '';
  let locality = '';

  for (const res of results) {
    for (const comp of res.address_components || []) {
      const types = comp.types || [];
      if (!countryCode && types.includes('country')) {
        countryCode = (comp.short_name || '').toUpperCase().slice(0, 2);
        countryName = comp.long_name || '';
      }
      if (!admin1 && types.includes('administrative_area_level_1')) {
        admin1 = comp.long_name || '';
      }
      if (!locality && (types.includes('locality') || types.includes('administrative_area_level_2'))) {
        locality = comp.long_name || '';
      }
    }
    if (countryCode && (admin1 || locality)) break;
  }

  if (!countryCode && !admin1 && !locality) return null;
  const region = admin1 || locality || '';
  const formattedArea = [region, countryName].filter(Boolean).join(', ');
  return { countryCode, countryName, region, locality, formattedArea };
}

/**
 * GET /api/maps/reverse-geocode?lat=...&lng=...
 * Server-side proxy to Google Maps Platform Geocoding API so the browser never
 * hits CORS issues or deprecated JS Geocoder classes. Returns only coarse
 * country and region labels; exact coordinates are never persisted.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get('lat'));
  const lng = Number(searchParams.get('lng'));

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return NextResponse.json({ error: 'Valid latitude and longitude are required.' }, { status: 400 });
  }

  const apiKey = getServerMapsApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Google Maps API key is not configured on the server.' },
      { status: 503 }
    );
  }

  // 1. Primary: Google Maps Geocoding API v4 (https://developers.google.com/maps/documentation/geocoding?utm_campaign=gmp_mcp_codeassist_v1_aistudio)
  try {
    const v4Url = new URL('https://geocode.googleapis.com/v4/geocode/location');
    v4Url.searchParams.set('location.latitude', lat.toFixed(5));
    v4Url.searchParams.set('location.longitude', lng.toFixed(5));
    v4Url.searchParams.set('languageCode', 'en');

    const v4Res = await fetch(v4Url.toString(), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents,results.types',
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
      cache: 'no-store',
    });

    const v4Json = (await v4Res.json().catch(() => null)) as V4GeocodeResponse | null;

    if (v4Res.status === 429 || v4Json?.error?.status === 'RESOURCE_EXHAUSTED') {
      return NextResponse.json(
        { error: 'Google Maps Platform quota reached.', quotaExceeded: true },
        { status: 429 }
      );
    }

    if (v4Res.ok && Array.isArray(v4Json?.results) && v4Json.results.length > 0) {
      const parsed = parseV4Components(v4Json.results);
      if (parsed) {
        return NextResponse.json({ data: parsed });
      }
    }
  } catch (err) {
    console.warn('Geocoding v4 request notice, trying Geocoding REST endpoint:', err);
  }

  // 2. Standard Geocoding HTTP REST API fallback
  try {
    const restUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    restUrl.searchParams.set('latlng', `${lat.toFixed(5)},${lng.toFixed(5)}`);
    restUrl.searchParams.set('language', 'en');
    restUrl.searchParams.set('result_type', 'country|administrative_area_level_1|locality');
    restUrl.searchParams.set('key', apiKey);

    const restRes = await fetch(restUrl.toString(), {
      method: 'GET',
      headers: {
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
      cache: 'no-store',
    });

    const restJson = (await restRes.json().catch(() => null)) as LegacyGeocodeResponse | null;

    if (restRes.status === 429 || restJson?.status === 'OVER_QUERY_LIMIT') {
      return NextResponse.json(
        { error: 'Google Maps Platform quota reached.', quotaExceeded: true },
        { status: 429 }
      );
    }

    if (restRes.ok && restJson?.status === 'OK' && Array.isArray(restJson.results)) {
      const parsed = parseRestComponents(restJson.results);
      if (parsed) {
        return NextResponse.json({ data: parsed });
      }
    }

    if (restJson?.status === 'ZERO_RESULTS') {
      return NextResponse.json(
        { error: 'No country or region found for the selected map point.' },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { error: restJson?.error_message || 'Unable to determine location from coordinates.' },
      { status: 502 }
    );
  } catch (err) {
    console.error('Reverse geocoding proxy error:', err);
    return NextResponse.json(
      { error: 'Unable to reach Google Maps Geocoding service.' },
      { status: 502 }
    );
  }
}
