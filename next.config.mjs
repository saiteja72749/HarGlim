import bundleAnalyzer from '@next/bundle-analyzer'
import { IMAGE_HOSTS } from './config/image-hosts.mjs'
import { API_URL } from './config/backend.mjs'

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
})

const apiOrigin = new URL(API_URL).origin

/** @type {import('next').NextConfig} */

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''} https://accounts.google.com https://www.gstatic.com https://va.vercel-scripts.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin} https://accounts.google.com https://vitals.vercel-insights.com`,
  "frame-src https://www.google.com https://accounts.google.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

const nextConfig = {
  poweredByHeader: false,
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    remotePatterns: IMAGE_HOSTS.map((hostname) => ({ protocol: 'https', hostname })),
  },
  devIndicators: false,
  async redirects() {
    return [
      { source: '/admin/analytics', destination: '/admin', permanent: false },
      { source: '/admin/notifications', destination: '/admin', permanent: false },
      { source: '/author/add-book', destination: '/author/manuscripts/new', permanent: true },
      { source: '/author/book-performance', destination: '/author/analytics#performance', permanent: true },
      { source: '/author/royalty-settlements', destination: '/author/royalties#settlements', permanent: true },
      { source: '/checkout/cart', destination: '/cart', permanent: true },
      { source: '/categories/:slug', destination: '/books?category=:slug', permanent: true },
      { source: '/categories', destination: '/books', permanent: true },
      // Same page as /reset-password: invitation emails may say "set password".
      { source: '/set-password/:token', destination: '/reset-password/:token', permanent: false },
      { source: '/set-password', destination: '/reset-password', permanent: false },
    ]
  },
  async headers() {
    const catalogFilters = ['q', 'category', 'tag', 'format', 'price', 'minPrice', 'maxPrice', 'sort', 'page'];
    return [
      ...catalogFilters.map((key) => ({
        source: '/books',
        has: [{ type: 'query', key }],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, follow' }],
      })),
      {
        source: '/:privateRoute(admin|author|dashboard|checkout|cart|login|register|forgot-password|reset-password|track-order)/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'private, no-store, max-age=0, must-revalidate' },
          { key: 'Netlify-CDN-Cache-Control', value: 'no-store' },
        ],
      },
      {
        source: '/api/content/revalidate',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ]
  },
}

export default withBundleAnalyzer(nextConfig)
