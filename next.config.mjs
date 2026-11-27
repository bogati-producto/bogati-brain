/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['127.0.0.1'],
  outputFileTracingIncludes: {
    '/api/recipes/horeca/**': ['./apps/cotizador-horeca/public/**/*'],
  },
};

export default nextConfig;
