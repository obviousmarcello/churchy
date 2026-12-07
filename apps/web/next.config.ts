import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { LEGACY_REDIRECTS } from "./lib/legacy-redirects";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Workspace packages are consumed as TypeScript source.
  transpilePackages: [
    "@churchy/contracts",
    "@churchy/email",
    "@churchy/data-mock",
    "@churchy/db",
    "@churchy/policy",
    "@churchy/hu",
    "@churchy/i18n",
    "@churchy/schedule",
    "@churchy/booking",
    "@churchy/calendar",
    "@churchy/events",
    "@churchy/presets",
    "@churchy/themes",
    "@churchy/ui",
  ],
  // In-process Postgres (WASM) of the music module's local mode: loaded from node_modules, so its
  // .wasm/.data files and contrib extensions resolve next to it (packages/db/src/local).
  serverExternalPackages: ["@electric-sql/pglite"],
  // Its snapshot (demo builds only, `scripts` of package.json): read from disk at the first music
  // request, so the server functions must carry it.
  outputFileTracingIncludes: { "/**": ["./.local-db/*.tgz"] },
  poweredByHeader: false,
  // Library uploads (D-79) are up to 10 MB: the server action body and the proxy buffer must take them.
  experimental: { serverActions: { bodySizeLimit: "12mb" }, proxyClientMaxBodySize: "12mb" },
  // Moved URLs (surfaces merged into the Munkatér app): permanent, see lib/legacy-redirects.ts.
  async redirects() {
    return [...LEGACY_REDIRECTS];
  },
  async headers() {
    // The workspace is private (D-53 AC3, SDD §20.1): never cached by a CDN or the browser and
    // never indexed.
    return [
      {
        // Anonymous site builder drafts: the token is in the URL, so never cached, indexed or leaked via Referer.
        source: "/piszkozat/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/munkater/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
