/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  // build keeps its working files apart from `next dev`, so building while dev runs can't break the dev server
  distDir: process.env.NODE_ENV === 'production' ? '.next-build' : '.next',
  // dev: Electron opens 127.0.0.1 while next dev announces localhost; allow it so hot reload keeps working
  allowedDevOrigins: ['127.0.0.1'],
  // Static export lands in out/; Electron serves it over http://127.0.0.1 (see electron/static-server.ts).
};

module.exports = nextConfig;
