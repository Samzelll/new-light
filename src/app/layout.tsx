import '../app/globals.css';
import type { Metadata } from 'next';
import { ReduxProvider } from '@/components/providers/ReduxProvider';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { AppShell } from '@/components/navigation/AppShell';
import { PwaRegister } from '@/components/providers/PwaRegister';
import { PerfInit } from '@/perf/PerfInit';

export const dynamic = 'force-dynamic';

export const viewport = {
  themeColor: '#131110',
};

export const metadata: Metadata = {
  title: 'Opinion Net',
  description: 'Curated spotlight feed for opinion voting contests, battles, and platform rankings.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/favicon.svg',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Lora:wght@500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap"
        />
        <link rel="preconnect" href="https://images.unsplash.com" />
      </head>
      <body className="bg-bg text-ink font-sans min-h-screen">
        <PerfInit />
        <ReduxProvider>
          <AuthProvider>
            <PwaRegister />
            <AppShell>{children}</AppShell>
          </AuthProvider>
        </ReduxProvider>
      </body>
    </html>
  );
}
