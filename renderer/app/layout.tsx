import type { ReactNode } from 'react';
import '@fontsource/caveat/500.css';
import '@fontsource/caveat/700.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import './globals.css';

export const metadata = { title: 'Stickies' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* the splash is in the page's HTML; on a reload it has had its moment, so hide it before it paints */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(sessionStorage.getItem('stickies.splash')==='1')document.documentElement.classList.add('no-splash')}catch(e){}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
