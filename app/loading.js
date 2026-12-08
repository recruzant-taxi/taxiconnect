'use client';

import CardSkeleton from '@/components/Skeleton';

// Page badalte hi turant yeh dikhta hai, taaki "kuch hua hi nahi" na lage
export default function Loading() {
  return <CardSkeleton count={3} />;
}
