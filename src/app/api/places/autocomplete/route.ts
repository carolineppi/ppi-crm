import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';

export async function GET(request: NextRequest) {
  const { errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  const input = (request.nextUrl.searchParams.get('input') || '').trim();
  if (input.length < 3) {
    return NextResponse.json({ predictions: [], configured: true });
  }

  const apiKey =
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    '';

  if (!apiKey) {
    return NextResponse.json({
      predictions: [],
      configured: false,
      message: 'GOOGLE_MAPS_API_KEY is not configured.',
    });
  }

  try {
    // Try Google Places API (New) first
    const newRes = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
      },
      body: JSON.stringify({
        input,
        includedRegionCodes: ['us'],
        includedPrimaryTypes: ['street_address', 'premise', 'subpremise', 'route'],
      }),
    });

    if (newRes.ok) {
      const newJson = await newRes.json();
      const suggestions = Array.isArray(newJson?.suggestions) ? newJson.suggestions : [];
      const predictions = suggestions
        .map((s: any) => s?.placePrediction)
        .filter(Boolean)
        .map((p: any) => ({
          placeId: p.placeId || '',
          description: p.text?.text || '',
          mainText: p.structuredFormat?.mainText?.text || p.text?.text || '',
          secondaryText: p.structuredFormat?.secondaryText?.text || '',
        }))
        .filter((p: any) => p.placeId && p.description);

      return NextResponse.json({ predictions, configured: true });
    }

    // Fallback to Google Places Legacy Autocomplete API
    const legacyUrl = new URL('https://maps.googleapis.com/maps/api/place/autocomplete/json');
    legacyUrl.searchParams.set('input', input);
    legacyUrl.searchParams.set('types', 'address');
    legacyUrl.searchParams.set('components', 'country:us');
    legacyUrl.searchParams.set('key', apiKey);

    const legacyRes = await fetch(legacyUrl.toString());
    const legacyJson = await legacyRes.json();

    if (legacyJson.status === 'OK' || legacyJson.status === 'ZERO_RESULTS') {
      const predictions = (legacyJson.predictions || []).map((p: any) => ({
        placeId: p.place_id,
        description: p.description,
        mainText: p.structured_formatting?.main_text || p.description,
        secondaryText: p.structured_formatting?.secondary_text || '',
      }));
      return NextResponse.json({ predictions, configured: true });
    }

    return NextResponse.json(
      {
        predictions: [],
        configured: true,
        error: legacyJson.error_message || legacyJson.status || 'Places lookup failed',
      },
      { status: 200 }
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        predictions: [],
        configured: true,
        error: err instanceof Error ? err.message : 'Places autocomplete failed',
      },
      { status: 200 }
    );
  }
}
