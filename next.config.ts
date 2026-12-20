import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The bot's source is zipped on request by /lead-bot/download, so ship it with that function.
  outputFileTracingIncludes: { "/lead-bot/download": ["./zt-lead-bot/**/*"] },
  outputFileTracingExcludes: { "/lead-bot/download": ["./zt-lead-bot/node_modules/**", "./zt-lead-bot/data/**", "./zt-lead-bot/out/**", "./zt-lead-bot/.env"] },
};

export default nextConfig;
