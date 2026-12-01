import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';

interface ParsedAddress {
  formattedAddress: string;
  street: string;
  city: string;
  state: string;
  zip: string;
}

function parseGoogleAddressComponents(
  components: Array<{ long_name?: string; short_name?: string; longText?: string; shortText?: string; types?: string[] }>,
  formattedAddress: string
): ParsedAddress {
  let streetNumber = '';
  let route = '';
  let city = '';
  let state = '';
  let zip = '';

  for (const c of components) {
    const types = c.types || [];
    const longVal = c.longText ?? c.long_name ?? '';
    const shortVal = c.shortText ?? c.short_name ?? '';

    if (types.includes('street_number')) streetNumber = longVal;
    else if (types.includes('route')) route = shortVal || longVal;
    else if (types.includes('locality')) city = longVal;
    else if (!city && types.includes('sublocality_level_1')) city = longVal;
    else if (!city && types.includes('administrative_area_level_3')) city = longVal;
    else if (types.includes('administrative_area_level_1')) state = shortVal || longVal;
    else if (types.includes('postal_code')) zip = longVal;
  }

  return {
    formattedAddress,
    street: [streetNumber, route].filter(Boolean).join(' ').trim(),
    city,
    state,
    zip,
  };
}

export async function GET(request: NextRequest) {
  const { errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  const placeId = (request.nextUrl.searchParams.get('placeId') || '').trim();
  if (!placeId) {
    return NextResponse.json({ error: 'placeId is required' }, { status: 400 });
  }

  const apiKey =
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    '';

  if (!apiKey) {
    return NextResponse.json({ error: 'GOOGLE_MAPS_API_KEY is not configured' }, { status: 400 });
  }

  try {
    // Try Places API (New) first
    const newRes = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
      {
        method: 'GET',
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'formattedAddress,addressComponents',
        },
      }
    );

    if (newRes.ok) {
      const newJson = await newRes.json();
      const parsed = parseGoogleAddressComponents(
        newJson.addressComponents || [],
        newJson.formattedAddress || ''
      );
      return NextResponse.json(parsed);
    }

    // Fallback to Legacy Place Details API
    const legacyUrl = new URL('https://maps.googleapis.com/maps/api/place/details/json');
    legacyUrl.searchParams.set('place_id', placeId);
    legacyUrl.searchParams.set('fields', 'address_components,formatted_address');
    legacyUrl.searchParams.set('key', apiKey);

    const legacyRes = await fetch(legacyUrl.toString());
    const legacyJson = await legacyRes.json();

    if (legacyJson.status === 'OK' && legacyJson.result) {
      const parsed = parseGoogleAddressComponents(
        legacyJson.result.address_components || [],
        legacyJson.result.formatted_address || ''
      );
      return NextResponse.json(parsed);
    }

    return NextResponse.json(
      { error: legacyJson.error_message || legacyJson.status || 'Place details failed' },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch place details' },
      { status: 500 }
    );
  }
}
