import { productName } from '@/lib/product';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { DEFAULT_THEME, THEMES, tokenCss } from '@/design/themes';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/urbanist';
import './globals.css';

export const metadata: Metadata = {
  title: productName,
  icons: { icon: '/fresi-light.png' },
  description: `Manage conferences, submit papers and complete reviews in ${productName}.`,
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-style={THEMES[DEFAULT_THEME].style} data-theme={DEFAULT_THEME}>
      <head>
        {/* The design tokens, generated from src/design/themes.ts. */}
        <style dangerouslySetInnerHTML={{ __html: tokenCss() }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
