import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Set only for local runs, by scripts/local-env.mjs.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow access to remote images (TMDB movie posters).
  images: {
    // Only files of our own. The optimizer keeps copies for hours, and a shared
    // card must be gone when sharing stops. Netlify uses its own image service,
    // which does not read this.
    localPatterns: [{ pathname: '/*.svg', search: '' }],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'image.tmdb.org',
        port: '',
        pathname: '/t/p/**', // TMDB poster paths follow /t/p/{size}/{hash}
      },
    ],
  },
  transpilePackages: ['motion'],
  turbopack: {
    root: process.cwd(),
  },
  async redirects() {
    return [{ source: '/night', destination: '/group', permanent: false }];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: true,
});
