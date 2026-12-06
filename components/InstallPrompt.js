'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n/provider';

export default function InstallPrompt() {
  const tx = useT();
  const [deferred, setDeferred] = useState(null);
  const [standalone, setStandalone] = useState(true);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    setStandalone(isStandalone);
    setIsIos(/iphone|ipad|ipod/i.test(window.navigator.userAgent));

    const onPrompt = (e) => {
      e.preventDefault();
      setDeferred(e);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', () => setDeferred(null));
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  if (standalone) return null;
  if (!deferred && !isIos) return null;

  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 bg-brand-light">
      <div className="text-sm">
        <p className="font-semibold text-brand">{tx("Install TaxiConnect on your phone")}</p>
        <p className="text-slate-600">
          {deferred
            ? tx("Open it like an app from your home screen.")
            : tx("Tap the Share button, then \"Add to Home Screen\".")}
        </p>
      </div>
      {deferred && (
        <button
          className="btn-primary"
          onClick={async () => {
            deferred.prompt();
            await deferred.userChoice;
            setDeferred(null);
          }}
        >
          {tx("Install app")}</button>
      )}
    </div>
  );
}
