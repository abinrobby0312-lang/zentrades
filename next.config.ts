import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // /lead-bot/download zips the bot's source on request and serves the built installers, so ship both with it.
  outputFileTracingIncludes: { "/lead-bot/download": ["./zt-lead-bot/**/*", "./installers/lead-bot/*"] },
  outputFileTracingExcludes: {
    "/lead-bot/download": ["./zt-lead-bot/node_modules/**", "./zt-lead-bot/data/**", "./zt-lead-bot/out/**", "./zt-lead-bot/build/**", "./zt-lead-bot/.env"],
  },
};

export default nextConfig;
