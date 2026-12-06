'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { DOC_TYPES, docStatus } from '@/lib/docs';
import { useT } from '@/lib/i18n/provider';

const HIDE_ON = ['/', '/login', '/terms', '/privacy', '/documents'];

// Document khatam hone se 1 mahine pehle se screen ke upar dikhta hai
export default function ExpiryBanner() {
  const tx = useT();
  const pathname = usePathname() || '/';
  const session = useSession();
  const uid = session?.user?.id;
  const [items, setItems] = useState([]);
  const [hidden, setHidden] = useState(false);
  const lastFetch = useRef(0);
  const prevPath = useRef(pathname);

  useEffect(() => {
    if (!uid) return;
    const leftDocuments = prevPath.current === '/documents' && pathname !== '/documents';
    prevPath.current = pathname;
    if (!leftDocuments && lastFetch.current && Date.now() - lastFetch.current < 5 * 60 * 1000) return;
    lastFetch.current = Date.now();
    let active = true;
    (async () => {
      const [d, v] = await Promise.all([
        supabase.from('documents').select('id, vehicle_id, doc_type, expiry_date').eq('owner_id', uid).not('expiry_date', 'is', null),
        supabase.from('vehicles').select('id, reg_number').eq('owner_id', uid),
      ]);
      if (!active) return;
      const reg = Object.fromEntries((v.data || []).map((x) => [String(x.id), x.reg_number]));
      const out = [];
      (d.data || []).forEach((x) => {
        const st = docStatus(x.expiry_date);
        if (st.state !== 'soon' && st.state !== 'expired') return;
        out.push({
          key: x.id,
          expired: st.state === 'expired',
          days: st.days,
          text: `${x.vehicle_id && reg[x.vehicle_id] ? `${reg[x.vehicle_id]} ka ` : ''}${DOC_TYPES[x.doc_type]?.label || x.doc_type}`,
        });
      });
      out.sort((a, b) => Number(b.expired) - Number(a.expired) || a.days - b.days);
      setItems(out);
    })();
    return () => {
      active = false;
    };
  }, [uid, pathname]);

  useEffect(() => {
    try {
      setHidden(window.sessionStorage.getItem('tc:expiry-hidden') === '1');
    } catch {
      // ignore
    }
  }, []);

  if (!uid || hidden || items.length === 0 || HIDE_ON.includes(pathname) || pathname.startsWith('/bill')) return null;

  const anyExpired = items.some((i) => i.expired);
  const first = items[0];
  const more = items.length - 1;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[4.75rem] z-20 mx-auto max-w-3xl px-4">
      <div
        className={`pointer-events-auto flex items-start gap-3 rounded-2xl px-4 py-3 text-sm shadow-lg ${
          anyExpired ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'
        }`}
        role="alert"
      >
        <Link href="/documents" className="flex-1">
          <b>{tx(first.text)}</b> {first.expired ? tx("khatam ho chuka hai") : tx("{0} din me khatam hoga", [first.days])}
          {more > 0 ? tx(" aur {0} aur document", [more]) : ''}{tx(". Renew karwayein.")}<span className="ml-1 font-semibold underline">{tx("Documents dekhein")}</span>
        </Link>
        <button
          onClick={() => {
            setHidden(true);
            try {
              window.sessionStorage.setItem('tc:expiry-hidden', '1');
            } catch {
              // ignore
            }
          }}
          aria-label={tx("Band karein")}
          className="text-lg leading-none"
        >
          ×
        </button>
      </div>
    </div>
  );
}
