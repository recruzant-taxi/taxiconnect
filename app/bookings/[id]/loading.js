'use client';

import { useParams } from 'next/navigation';
import BookingPreview from '@/components/BookingPreview';
import { getPrimed } from '@/lib/bookingCache';

// Card par tap karte hi, details aane se pehle booking ka dhancha turant dikhta hai
export default function Loading() {
  const { id } = useParams();
  return <BookingPreview booking={getPrimed(id)} />;
}
