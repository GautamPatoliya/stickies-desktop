/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  // dev: Electron opens 127.0.0.1 while next dev announces localhost; allow it so hot reload keeps working
  allowedDevOrigins: ['127.0.0.1'],
  // Static export lands in out/; Electron serves it over http://127.0.0.1 (see electron/static-server.ts).
};

module.exports = nextConfig;
