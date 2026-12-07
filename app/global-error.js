'use client';

export default function GlobalError({ reset }) {
  return (
    <html lang="en">
      <body>
        <main style={{ maxWidth: 560, margin: '12vh auto', padding: 24, fontFamily: 'system-ui, sans-serif', textAlign: 'center' }}>
          <h1>TaxiConnect could not load this page</h1>
          <p>Please retry. If the issue continues, refresh the app or contact support.</p>
          <button type="button" onClick={() => reset()} style={{ padding: '10px 18px', cursor: 'pointer' }}>Try again</button>
        </main>
      </body>
    </html>
  );
}
