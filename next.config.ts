import type { NextConfig } from 'next';

/**
 * No page is ever shown inside another site's frame. On this PC only, the app may frame itself,
 * so several screen widths can be checked side by side in one browser tab.
 */
const local = process.env.NODE_ENV === 'development';
const frameHeaders = [
  { key: 'X-Frame-Options', value: local ? 'SAMEORIGIN' : 'DENY' },
  { key: 'Content-Security-Policy', value: `frame-ancestors ${local ? "'self'" : "'none'"}` },
];

const nextConfig: NextConfig = {
  // The dev badge sits on top of the "Demo, sample data" label.
  devIndicators: false,
  reactStrictMode: true,
  poweredByHeader: false,
  // The app is opened at 127.0.0.1 on this PC; let the dev server's live reload answer it.
  allowedDevOrigins: ['127.0.0.1'],
  headers() {
    return Promise.resolve([
      {
        // Every response: never shown inside another site's frame, HTTPS only once seen, no
        // guessing of file types, search engines leave the whole demo alone, another site learns
        // at most our address (never which page), and no page may use the camera, microphone or
        // location.
        source: '/:path*',
        headers: [
          ...frameHeaders,
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      {
        // Client links (this rule comes last, so its Referrer-Policy is the one that counts
        // there): the token in the address never goes on to another site and the page is
        // never kept by a cache. same-origin, not no-referrer: a plain form post must carry its
        // own origin or the server refuses the form's server action.
        source: '/p/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
    ]);
  },
};

export default nextConfig;
