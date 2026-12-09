/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  // `next dev` keeps its working files in .next-dev, so a build (which uses .next and exports to out/)
  // can run while dev is up without wiping the dev server's chunks. Never set distDir for the build:
  // with output: 'export' that moves the exported site away from out/, which Electron serves.
  ...(process.env.NODE_ENV === 'production' ? {} : { distDir: '.next-dev' }),
  // dev: Electron opens 127.0.0.1 while next dev announces localhost; allow it so hot reload keeps working
  allowedDevOrigins: ['127.0.0.1'],
  // Static export lands in out/; Electron serves it over http://127.0.0.1 (see electron/static-server.ts).
};

module.exports = nextConfig;
