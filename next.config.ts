import type { NextConfig } from "next";

// These routes read the bot's files from zt-lead-bot/ at request time (zip, bundle, install scripts), so ship them along.
const botRoutes = ["/lead-bot/download", "/api/bot/bundle", "/api/bot/install.sh", "/api/bot/install.ps1"];
const botFiles = ["./zt-lead-bot/**/*"];
const notShipped = ["./zt-lead-bot/node_modules/**", "./zt-lead-bot/data/**", "./zt-lead-bot/out/**", "./zt-lead-bot/logs/**", "./zt-lead-bot/build/**", "./zt-lead-bot/node/**", "./zt-lead-bot/.env"];

const nextConfig: NextConfig = {
  outputFileTracingIncludes: Object.fromEntries(botRoutes.map((r) => [r, botFiles])),
  outputFileTracingExcludes: Object.fromEntries(botRoutes.map((r) => [r, notShipped])),
};

export default nextConfig;
