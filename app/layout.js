import './globals.css';
import { cookies } from 'next/headers';
import Navbar from '@/components/Navbar';
import ConfigWarning from '@/components/ConfigWarning';
import Link from 'next/link';
import PwaRegister from '@/components/PwaRegister';
import BottomNav from '@/components/BottomNav';
import ExpiryBanner from '@/components/ExpiryBanner';
import { LanguageProvider } from '@/lib/i18n/provider';

export const metadata = {
  title: 'TaxiConnect India',
  description: 'B2B taxi marketplace and free taxi invoice maker for drivers, operators and travel agents',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icon-192.png',
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    title: 'TaxiConnect',
    statusBarStyle: 'default',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0B3A8F',
};

const LANG_CODES = ['en', 'hi', 'hinglish'];

export default async function RootLayout({ children }) {
  // Language cookie se aati hai. Default English.
  const saved = (await cookies()).get('tc_lang')?.value;
  const lang = LANG_CODES.includes(saved) ? saved : 'en';

  return (
    <html lang={lang === 'hi' ? 'hi' : 'en-IN'}>
      <body>
        <LanguageProvider initialLang={lang}>
          <PwaRegister />
          <Navbar />
          <ExpiryBanner />
          <ConfigWarning />
          <main className="mx-auto w-full max-w-3xl px-4 pb-6 pt-5">{children}</main>
          <footer className="mx-auto max-w-3xl px-4 pb-28 pt-0 text-center text-xs text-slate-400">
            <Link href="/terms" className="hover:text-slate-600">Terms</Link>
            {' · '}
            <Link href="/privacy" className="hover:text-slate-600">Privacy</Link>
            {' · '}
            TaxiConnect India
          </footer>
          <BottomNav />
        </LanguageProvider>
      </body>
    </html>
  );
}
