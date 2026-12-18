import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { QueryProvider } from '@/providers/query-provider';
import { ThemeProvider } from '@/providers/theme-provider';
import { WalletProvider } from '@/providers/wallet-provider';
import { Toaster } from '@/components/ui/toaster';
import { NotificationCenter } from '@/components/notification-center';
import '@/styles/theme.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: 'Handsoff',
  description: 'Handsoff frontend application',
};

const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const messages = await getMessages();

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <meta httpEquiv="Content-Security-Policy" content={contentSecurityPolicy} />
      </head>
      <body className={inter.variable}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider>
            <QueryProvider>
              <WalletProvider>
                <div className="fixed right-4 top-4 z-40">
                  <NotificationCenter />
                </div>
                {children}
                <Toaster />
              </WalletProvider>
            </QueryProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
                var isMobilePwa = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
                if (!isMobilePwa) return;
                window.addEventListener('load', function () {
                  navigator.serviceWorker.register('/sw.js').then(function (registration) {
                    if (!('Notification' in window)) return;
                    var requestPermission = function () {
                      return Notification.requestPermission().then(function (permission) {
                        if (permission !== 'granted') return;
                        return registration.pushManager.getSubscription().then(function (existing) {
                          if (existing) return existing;
                          return registration.pushManager.subscribe({ userVisibleOnly: true });
                        }).then(function (subscription) {
                          if (!subscription) return;
                          try {
                            localStorage.setItem('handsoff.pushSubscription', JSON.stringify(subscription));
                          } catch (e) {}
                          return fetch('/api/push/subscribe', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(subscription),
                          }).catch(function () {});
                        });
                      });
                    };
                    if (Notification.permission === 'granted') {
                      requestPermission();
                    } else if (Notification.permission === 'default') {
                      requestPermission();
                    }
                  }).catch(function () {});
                });
              })();
            `,
          }}
        />
      </body>
    </html>
  );
}
