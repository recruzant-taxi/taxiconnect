'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/hooks';
import InstallPrompt from '@/components/InstallPrompt';
import { useT } from '@/lib/i18n/provider';

const FEATURES = [
  {
    title: 'Free taxi invoice maker',
    text: 'GST invoices and trip bills in English, with duty slip and toll receipts merged into one PDF. Share on WhatsApp.',
  },
  {
    title: 'Booking post karo',
    text: 'Agent apni booking rate aur commission ke saath daalta hai, driver seedha accept karta hai.',
  },
  {
    title: 'Khali gaadi dikhao',
    text: 'Driver apni khali gaadi ka route post kare, agent call ya chat karke booking de.',
  },
  {
    title: 'Sahi gaadi, sahi booking',
    text: 'Sedan wale ko sedan ki hi booking milti hai, Innova wale ko Innova ki.',
  },
  {
    title: 'Saaf hisaab',
    text: 'Commission ka record dono taraf se confirm hota hai, jhagda kam.',
  },
];

export default function Home() {
  const tx = useT();
  const session = useSession();
  const router = useRouter();

  useEffect(() => {
    if (session) router.replace('/bookings');
  }, [session, router]);

  return (
    <div>
      <section className="rounded-3xl bg-brand px-6 py-10 text-white">
        <h1 className="text-3xl font-bold leading-tight">
          {tx("Taxi business ka apna")}<span className="text-accent"> {" "}{tx("B2B marketplace")}</span>
        </h1>
        <p className="mt-3 max-w-xl text-blue-100">
          {tx("Agents, drivers, owners aur operators ek hi jagah. WhatsApp groups ke jhanjhat se chhutkara.")}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/login?mode=signup" className="btn-accent">
            {tx("Free me shuru karein")}</Link>
          <Link href="/login" className="btn border border-white/40 text-white hover:bg-white/10">
            {tx("Login")}</Link>
        </div>
        <p className="mt-4 text-sm text-blue-200">{tx("3 mahine free trial, mahine me 5 rides.")}</p>
      </section>

      <div className="mt-6"><InstallPrompt /></div>

      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        {FEATURES.map((f) => (
          <div key={f.title} className="card">
            <h2 className="font-semibold text-brand">{tx(f.title)}</h2>
            <p className="mt-1 text-sm text-slate-600">{tx(f.text)}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
