'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

// Kisi bhi link par tap karte hi upar progress bar dikhata hai, aur wahi link dobara dabane se
// navigation beech me ruk na jaye (bar bar tap karne se page der se khulta tha).
export default function NavProgress() {
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const pending = useRef(null);
  const timer = useRef(null);

  useEffect(() => {
    setBusy(false);
    pending.current = null;
    clearTimeout(timer.current);
  }, [pathname]);

  useEffect(() => {
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      let url;
      try {
        url = new URL(a.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      const key = url.pathname + url.search;
      if (key === window.location.pathname + window.location.search) return;
      if (pending.current === key) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      pending.current = key;
      setBusy(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setBusy(false);
        pending.current = null;
      }, 10000);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  if (!busy) return null;
  return (
    <div className="nav-progress" role="progressbar" aria-label="Loading">
      <span />
    </div>
  );
}
