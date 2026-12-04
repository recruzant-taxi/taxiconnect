import Link from 'next/link';

// Market ke upar: Bookings | Khali Gaadi
export default function MarketTabs({ active, showBookings = true }) {
  const on = (k) => `seg-item ${active === k ? 'seg-item-on' : ''}`;
  return (
    <div className="seg">
      {showBookings && <Link href="/bookings" className={on('bookings')}>Bookings</Link>}
      <Link href="/availability" className={on('free')}>Khali Gaadi</Link>
    </div>
  );
}
