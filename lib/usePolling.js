'use client';

import { useEffect, useRef } from 'react';

// Har `ms` par fn chalata hai, par sirf jab tab/app screen par dikh raha ho. Wapas aane par turant ek baar.
// (Pehli baar ka load page khud karta hai; yeh sirf baad ka refresh sambhalta hai.)
export function usePolling(fn, ms) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && !document.hidden) ref.current();
    };
    const timer = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [ms]);
}
