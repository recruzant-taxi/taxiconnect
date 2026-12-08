import './globals.css';
import Navbar from '@/components/Navbar';
import ConfigWarning from '@/components/ConfigWarning';
import Link from 'next/link';
import PwaRegister from '@/components/PwaRegister';
import BottomNav from '@/components/BottomNav';
import ExpiryBanner from '@/components/ExpiryBanner';
import NavProgress from '@/components/NavProgress';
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

// Layout static rakha hai (cookies() nahi), taaki har page badalne par server tak na jana pade.
// Language browser me cookie se padhi jati hai (LanguageProvider).
export default function RootLayout({ children }) {
  return (
    <html lang="en-IN">
      <body>
        <LanguageProvider>
          <NavProgress />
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
