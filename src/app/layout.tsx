import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Pinpoint', template: '%s | Pinpoint' },
  description: 'See where your golf shots really land, and pick the club and aim that suit your pattern.',
  manifest: '/manifest.webmanifest',
};
export const viewport: Viewport = { themeColor: '#123324', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
