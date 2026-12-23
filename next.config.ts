import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  // Keep the root fixed: a lockfile higher up the workspace would otherwise be picked up.
  turbopack: { root: import.meta.dirname },
};
export default config;
