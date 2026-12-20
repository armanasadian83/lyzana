import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(webRoot, '..');
const api = new URL(process.env.LYZANA_API_ORIGIN || 'http://127.0.0.1:4000');

if (!['http:', 'https:'].includes(api.protocol) || api.username || api.password || api.pathname !== '/' || api.search || api.hash) {
  throw new Error('LYZANA_API_ORIGIN must be the HTTP(S) origin of the Lyzana Express API.');
}

/** @type {import('next').NextConfig} */
const config = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  poweredByHeader: false,
  outputFileTracingRoot: repositoryRoot,
  images: { disableStaticImages: true },
  env: { NEXT_PUBLIC_LYZANA_WEB: '1' },
  transpilePackages: [
    'react-native-web', 'react-native-svg', 'react-native-safe-area-context', 'lucide-react-native',
    'expo-linear-gradient', 'expo-modules-core', 'expo-crypto', 'expo-secure-store',
  ],
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
      ],
    }];
  },
  async rewrites() {
    return [
      { source: '/api/health', destination: `${api.origin}/health` },
      { source: '/api/v1/auth/:path*', destination: `${api.origin}/v1/auth/:path*` },
      { source: '/api/v1/me', destination: `${api.origin}/v1/me` },
      { source: '/api/v1/analyses/:path*', destination: `${api.origin}/v1/analyses/:path*` },
    ];
  },
  webpack(webpackConfig, { dev, webpack }) {
    // Keep Expo's native resolution in Metro and select the browser variants only here.
    webpackConfig.resolve.alias = {
      ...webpackConfig.resolve.alias,
      'react-native$': 'react-native-web',
      '@react-native/assets-registry/registry$': 'react-native-web/asset-registry.js',
      'expo-router$': path.join(webRoot, 'src/expo-router.tsx'),
      'expo-image-picker$': path.join(webRoot, 'src/expo-image-picker.ts'),
      'expo-image-manipulator$': path.join(webRoot, 'src/expo-image-manipulator.ts'),
    };
    webpackConfig.resolve.extensions = ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', ...webpackConfig.resolve.extensions];
    webpackConfig.plugins.push(new webpack.DefinePlugin({
      __DEV__: JSON.stringify(dev),
      'process.env.EXPO_OS': JSON.stringify('web'),
    }));
    webpackConfig.module.rules.push({
      test: /\.(png|jpe?g)$/i,
      include: path.join(repositoryRoot, 'assets'),
      type: 'asset/resource',
      generator: { filename: 'static/media/[name].[contenthash:8][ext]' },
    });
    return webpackConfig;
  },
};

export default config;
