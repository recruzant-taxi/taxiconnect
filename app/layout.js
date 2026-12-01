import './globals.css';
import Navbar from '@/components/Navbar';
import ConfigWarning from '@/components/ConfigWarning';

export const metadata = {
  title: 'TaxiConnect India',
  description: 'Taxi agents, drivers aur operators ke liye B2B intercity taxi marketplace',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0B3A8F',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en-IN">
      <body>
        <Navbar />
        <ConfigWarning />
        <main className="mx-auto w-full max-w-3xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
