'use client';

import { useCallback, useEffect, useState } from 'react';
import { getMyLocation } from '@/lib/location';

// loc: undefined = dhundh raha hai, null = nahi mili, object = mil gayi
export function useMyLocation(profile) {
  const [loc, setLoc] = useState(undefined);
  const city = profile ? profile.city : undefined;
  const ready = profile !== undefined;

  const refresh = useCallback(
    async (force = false) => {
      setLoc(undefined);
      setLoc(await getMyLocation(city, { force }));
    },
    [city]
  );

  useEffect(() => {
    if (ready) refresh(false);
  }, [ready, refresh]);

  return { loc, refresh };
}
