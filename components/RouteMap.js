'use client';

import { useCallback } from 'react';
import { useState } from 'react';
import LeafletRouteMap from '@/components/LeafletRouteMap';
import GoogleRouteMap from '@/components/GoogleRouteMap';

// NEXT_PUBLIC_GOOGLE_MAPS_API_KEY set ho to Google Maps, warna (ya Google script hi na chale to) free OpenStreetMap.
// Koi technical error user ko nahi dikhta, sirf browser console me aata hai.
export default function RouteMap(props) {
  const hasKey = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
  const [googleFailed, setGoogleFailed] = useState(false);
  const onFail = useCallback((why) => {
    console.warn('[map] Google Map nahi chala, free map use ho raha hai:', why);
    setGoogleFailed(true);
  }, []);

  if (hasKey && !googleFailed) return <GoogleRouteMap {...props} onFail={onFail} />;
  return <LeafletRouteMap {...props} />;
}
