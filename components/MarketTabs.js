'use client';

import Link from 'next/link';

// Market ke upar: Bookings | Khali Gaadi (sabhi users ke liye)
export default function MarketTabs({ active }) {
  const on = (k) => `seg-item ${active === k ? 'seg-item-on' : ''}`;
  return (
    <div className="seg">
      <Link href="/bookings" className={on('bookings')}>Bookings</Link>
      <Link href="/availability" className={on('free')}>Free Vehicles</Link>
    </div>
  );
}
