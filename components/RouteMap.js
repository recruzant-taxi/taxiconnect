'use client';

import { useCallback, useState } from 'react';
import LeafletRouteMap from '@/components/LeafletRouteMap';
import GoogleRouteMap from '@/components/GoogleRouteMap';

// NEXT_PUBLIC_GOOGLE_MAPS_API_KEY set ho to Google Maps, warna (ya Google me dikkat aaye to) free OpenStreetMap
export default function RouteMap(props) {
  const hasKey = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
  const [googleFailed, setGoogleFailed] = useState(false);
  const onFail = useCallback(() => setGoogleFailed(true), []);
  if (hasKey && !googleFailed) return <GoogleRouteMap {...props} onFail={onFail} />;
  return <LeafletRouteMap {...props} />;
}
