import './globals.css';
import { cookies } from 'next/headers';
import Navbar from '@/components/Navbar';
import ConfigWarning from '@/components/ConfigWarning';
import Link from 'next/link';
import PwaRegister from '@/components/PwaRegister';
import BottomNav from '@/components/BottomNav';
import ExpiryBanner from '@/components/ExpiryBanner';
import { LanguageProvider } from '@/lib/i18n/provider';
import LanguageGate from '@/components/LanguageGate';
import { DEFAULT_LANG, getLang, isValidLang, loadDict } from '@/lib/i18n';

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

export default async function RootLayout({ children }) {
  // Language cookie se aati hai. Default English. Pehli baar (koi cookie nahi) to language chunne ki screen aati hai.
  const jar = await cookies();
  const saved = jar.get('tc_lang')?.value;
  const lang = isValidLang(saved) ? saved : DEFAULT_LANG;
  const needsChoice = !saved && !jar.get('tc_lang_set');
  const initialDict = lang === DEFAULT_LANG ? null : await loadDict(lang);

  return (
    <html lang={getLang(lang).htmlLang}>
      <body>
        <LanguageProvider initialLang={lang} initialDict={initialDict}>
          <LanguageGate needsChoice={needsChoice} />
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
