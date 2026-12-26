import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const sharedAssetsDir = path.resolve(repoRoot, 'assets');
const samplesDir = path.resolve(repoRoot, 'GameConvert/samples');

/**
 * Serves the shared repo-root `assets/` directory at `${base}assets/` during dev/preview
 * and copies it into `dist/assets/` on production build, avoiding any SVG duplication.
 */
function sharedSvgAssetsPlugin(): Plugin {
  let outDir = path.resolve(__dirname, 'dist');
  let baseUrl = '/';

  const createMiddleware = () => {
    const normalizedBase =
      baseUrl === './' || baseUrl === '' ? '/' : baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const prefix = `${normalizedBase}assets/`;
    return (
      req: { url?: string },
      res: {
        statusCode: number;
        setHeader(name: string, value: string): void;
        end(body?: Buffer | string): void;
      },
      next: () => void,
    ) => {
      const reqPath = (req.url ?? '').split('?')[0] ?? '';
      if (!reqPath.startsWith(prefix)) {
        next();
        return;
      }
      const rel = decodeURIComponent(reqPath.slice(prefix.length));
      const fullPath = path.resolve(sharedAssetsDir, rel);
      if (!fullPath.startsWith(sharedAssetsDir) || !fs.existsSync(fullPath)) {
        next();
        return;
      }
      if (fullPath.endsWith('.svg')) {
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      }
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.statusCode = 200;
      res.end(fs.readFileSync(fullPath));
    };
  };

  return {
    name: 'shared-svg-assets',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      baseUrl = config.base;
    },
    configureServer(server) {
      server.middlewares.use(createMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createMiddleware());
    },
    closeBundle() {
      if (fs.existsSync(sharedAssetsDir)) {
        fs.cpSync(sharedAssetsDir, path.join(outDir, 'assets'), { recursive: true });
      }
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE ?? './',
  plugins: [
    react(),
    tailwindcss(),
    sharedSvgAssetsPlugin(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'icons/tm-icon.svg',
        'icons/tm-icon-192.png',
        'icons/tm-icon-512.png',
        'icons/apple-touch-icon.png',
      ],
      manifest: {
        id: './',
        name: 'Terra Mysticalculator',
        short_name: 'TMCalc',
        description:
          'A calculator, replay, and analysis board for Terra Mystica with full rules enforcement.',
        start_url: '.',
        scope: '.',
        theme_color: '#070b0f',
        background_color: '#070b0f',
        display: 'standalone',
        orientation: 'any',
        file_handlers: [
          {
            action: './',
            accept: {
              'application/json': ['.tmcalc', '.tmmap'],
            },
          },
        ],
        icons: [
          {
            src: 'icons/tm-icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/tm-icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/tm-icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        screenshots: [
          {
            src: 'screenshots/desktop-wide.png',
            sizes: '1280x720',
            type: 'image/png',
            form_factor: 'wide',
            label: 'Terra Mysticalculator desktop board and player panels',
          },
          {
            src: 'screenshots/mobile-narrow.png',
            sizes: '412x844',
            type: 'image/png',
            form_factor: 'narrow',
            label: 'Terra Mysticalculator portrait mobile map and round tiles',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Keep the ~5 MB of SVG portraits/landscapes lazy-cached on demand and exclude PWA install screenshots.
        globIgnores: [
          'assets/portraits/**',
          'assets/landscapes/**',
          'assets/fan-landscapes/**',
          'screenshots/**',
        ],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(portraits|landscapes|fan-landscapes)\/.*\.svg$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tmcalc-svg-art-v1',
              expiration: {
                maxEntries: 150,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@core': path.resolve(__dirname, 'src/core'),
      '@convert': path.resolve(__dirname, 'src/convert'),
      '@art': path.resolve(__dirname, 'src/art'),
      '@store': path.resolve(__dirname, 'src/store'),
      '@storage': path.resolve(__dirname, 'src/storage'),
      '@ui': path.resolve(__dirname, 'src/ui'),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 20,
            },
            {
              name: 'core-engine',
              test: /[\\/]src[\\/]core[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    fs: {
      allow: [__dirname, sharedAssetsDir, samplesDir],
    },
  },
});
