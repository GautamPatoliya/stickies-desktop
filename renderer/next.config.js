/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  // Static export lands in out/; Electron serves it over http://127.0.0.1 (see electron/static-server.ts).
};

module.exports = nextConfig;
