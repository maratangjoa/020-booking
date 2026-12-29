import type { NextConfig } from 'next'

// The browser only ever talks to this origin; login, callback and API calls are proxied to the Spring api (docs/09 A3).
// Server-only setting (no NEXT_PUBLIC_ prefix), so the api address never reaches the client bundle.
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://127.0.0.1:8080'
const API_PATHS = ['/api/:path*', '/oauth2/:path*', '/login/oauth2/:path*']

const nextConfig: NextConfig = {
  async rewrites() {
    return API_PATHS.map((source) => ({ source, destination: `${API_ORIGIN}${source}` }))
  },
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Mock deal photos; picsum redirects /seed/... to fastly.picsum.photos.
    remotePatterns: [
      { protocol: 'https', hostname: 'picsum.photos' },
      { protocol: 'https', hostname: 'fastly.picsum.photos' },
    ],
  },
}

export default nextConfig
