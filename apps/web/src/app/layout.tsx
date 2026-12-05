import { PrivacyAnalytics } from '@/components/layout/privacy-analytics';
import type { Metadata } from 'next';
import Script from 'next/script';
import { ConditionalAppHeader } from '@/components/layout/conditional-header';
import { AppProviders } from '@/components/ui/app-providers';
import {
  atkinsonHyperlegible,
  barlowCondensed,
  ibmPlexSans,
  inter,
  literata,
  manrope,
} from './fonts';
import './globals.css';

export const metadata: Metadata = {
  title: 'FresiCMT',
  referrer: 'no-referrer',
  description:
    'Academic conference management — submissions, peer review, decisions, and registration in one platform.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${literata.variable} ${manrope.variable} ${ibmPlexSans.variable} ${atkinsonHyperlegible.variable} ${barlowCondensed.variable}`}
    >
      <body className={inter.className}>
        <Script
          id="analytics-privacy"
          strategy="beforeInteractive"
        >{`window.conferenceAnalyticsBeforeSend = function(type, payload) {
          var excluded = /\\/(?:auth|sign-in|sign-up|join|reviewer-invite|reviewer-invitations)(?:\\/|$)/;
          if (excluded.test(window.location.pathname)) return false;
          if (payload && payload.url && excluded.test(new URL(payload.url, window.location.origin).pathname)) return false;
          if (payload && payload.referrer) { try { var ref = new URL(payload.referrer, window.location.origin); payload.referrer = excluded.test(ref.pathname) ? '' : ref.origin + ref.pathname; } catch (_) { payload.referrer = ''; } }
          return payload;
        };`}</Script>
        <PrivacyAnalytics />
        <AppProviders>
          <ConditionalAppHeader />
          {children}
        </AppProviders>
      </body>
    </html>
  );
}
