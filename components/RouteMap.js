'use client';

import { useCallback, useState } from 'react';
import LeafletRouteMap from '@/components/LeafletRouteMap';
import GoogleRouteMap from '@/components/GoogleRouteMap';

// NEXT_PUBLIC_GOOGLE_MAPS_API_KEY set ho to Google Maps, warna (ya Google me dikkat aaye to) free OpenStreetMap.
// Google fail ho to neeche wajah dikhti hai, taaki theek karna aasan ho.
export default function RouteMap(props) {
  const hasKey = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
  const [failure, setFailure] = useState('');
  const onFail = useCallback((why) => setFailure(String(why || 'Pata nahi chala')), []);

  if (hasKey && !failure) return <GoogleRouteMap {...props} onFail={onFail} />;
  return (
    <div className="space-y-2">
      {failure && (
        <p className="rounded-2xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Google Map chalu nahi ho paaya, abhi free map dikh raha hai. Kaaran: {failure}
        </p>
      )}
      {!hasKey && (
        <p className="text-[11px] text-slate-400">Google key abhi site me judi nahi hai (Vercel me variable daal kar Redeploy karein).</p>
      )}
      <LeafletRouteMap {...props} />
    </div>
  );
}
