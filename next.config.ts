import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Load the Scalekit SDK from node_modules at runtime rather than bundling it.
  serverExternalPackages: ['@scalekit-sdk/node'],
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
};

export default nextConfig;
