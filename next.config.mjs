/** @type {import('next').NextConfig} */
const isProduction = process.env.NODE_ENV === "production";

const cspDirectives = [
  "default-src 'self'",
  // In production builds and runtime, 'unsafe-eval' is strictly eliminated.
  // In local development, Next.js Fast Refresh and webpack eval source maps require eval.
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  "media-src 'self' blob: https:",
  "frame-src 'self' https://docs.google.com https://player.mediadelivery.net https://iframe.mediadelivery.net https://*.mediadelivery.net https://video.bunnycdn.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

const securityHeaders = [
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "X-Frame-Options",
    value: "SAMEORIGIN",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=(), fullscreen=*, picture-in-picture=*, encrypted-media=*, autoplay=*",
  },
  {
    key: "Content-Security-Policy",
    value: cspDirectives.join("; "),
  },
  ...(process.env.NODE_ENV === "production"
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains; preload",
        },
      ]
    : []),
];

const nextConfig = {
  serverExternalPackages: ["maxmind"],
  reactStrictMode: true,
  poweredByHeader: false, // Prevents X-Powered-By: Next.js leakage
  output: process.env.NEXT_OUTPUT_STANDALONE === "true" ? "standalone" : undefined,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
