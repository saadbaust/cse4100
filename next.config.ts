import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // Sends the title inside the page. Next.js would otherwise add it a moment later.
  htmlLimitedBots: /.*/,
  // Vercel takes only files that the code imports. The empty forms and the migrations are read while the app runs.
  outputFileTracingIncludes: { "/api/forms/**": ["./forms/*.docx"], "/api/export/**": ["./drizzle/*.sql", "./drizzle/meta/_journal.json"] },
  // Vercel refuses requests above 4.5 MB. The forms allow files up to 4 MB.
  experimental: { serverActions: { bodySizeLimit: "4.4mb" } },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000" },
      ],
    },
  ],
};

export default config;
