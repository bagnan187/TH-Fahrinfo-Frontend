/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export', // Das hier zwingt Next.js dazu, statische Dateien zu erstellen
  images: { unoptimized: true } 
};
export default nextConfig;