import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import './styles/observatory.css';
import './styles/panel.css';
import './styles/camera.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://seasonal-project-2026.vercel.app'),
  title: { default: '관측 일지 | 밤하늘 이어보기', template: '%s | 밤하늘 이어보기' },
  description: '회고 글을 쓰면 말들이 별이 되고, 같은 문장에 나온 말끼리 별자리로 이어져요.',
  openGraph: { type: 'website', siteName: '밤하늘 이어보기', locale: 'ko_KR' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#05070d',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Do+Hyeon&family=IBM+Plex+Sans+KR:wght@400;500;600&family=Nanum+Gothic+Coding:wght@400;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
