'use client';

import { useEffect, useState } from 'react';

// Scroll karne par list me aur items dikhata hai (jaise jaise neeche jaao, aur door ke shehar)
export function useInfinite(total, step = 12) {
  const [shown, setShown] = useState(step);
  const [node, setNode] = useState(null);

  useEffect(() => {
    setShown(step);
  }, [total, step]);

  useEffect(() => {
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) setShown((n) => Math.min(total, n + step));
      },
      { rootMargin: '400px' }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [node, total, step, shown]);

  return { shown, ref: setNode, hasMore: shown < total };
}
