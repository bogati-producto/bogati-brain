/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['127.0.0.1','giftcard.localhost'],
  outputFileTracingIncludes: {
    '/api/recipes/horeca/**': ['./apps/cotizador-horeca/public/**/*','./node_modules/pdf-lib/dist/pdf-lib.esm.min.js'],
  },
};

export default nextConfig;
