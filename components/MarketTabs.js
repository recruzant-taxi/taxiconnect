'use client';

import Link from 'next/link';
import { useT } from '@/lib/i18n/provider';

// Market ke upar: Bookings | Khali Gaadi (sabhi users ke liye)
export default function MarketTabs({ active }) {
  const tx = useT();
  const on = (k) => `seg-item ${active === k ? 'seg-item-on' : ''}`;
  return (
    <div className="seg">
      <Link href="/bookings" className={on('bookings')}>{tx("Bookings")}</Link>
      <Link href="/availability" className={on('free')}>{tx("Khali Gaadi")}</Link>
    </div>
  );
}
