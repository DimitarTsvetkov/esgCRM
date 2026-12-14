import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@esg/auth", "@esg/i18n", "@esg/catalogue"],
  // Headless Chromium for the ESG Passport PDF is loaded at run time, not bundled.
  serverExternalPackages: ["playwright-core", "@sparticuz/chromium"],
  // On Vercel the packed Chromium (step 2.12) is read from disk at run time, so the PDF routes
  // must ship its bin/ folder; file tracing does not see files that are not imported.
  outputFileTracingIncludes: {
    "/api/**": ["./node_modules/@sparticuz/chromium/bin/**"],
    "/[locale]/**": ["./node_modules/@sparticuz/chromium/bin/**"],
  },
  // Bank statements up to 20 MB are sent to server actions (step 1.2); a little room for the form.
  // Security headers on every response (step 1.9 security review). Scripts are not restricted by
  // CSP yet: Next.js inline scripts need nonces, which come with the production setup.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
            : []),
        ],
      },
    ];
  },
  experimental: {
    serverActions: { bodySizeLimit: "21mb" },
    proxyClientMaxBodySize: "21mb",
  },
};

export default withNextIntl(nextConfig);
