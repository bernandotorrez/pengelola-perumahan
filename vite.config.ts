import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  optimizeDeps: { include: ['@zxing/browser'] },
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
    }),
    tailwindcss(),
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'favicon.ico', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'og-image.png'],
      manifest: {
        id: '/',
        name: 'SatuPagar',
        short_name: 'SatuPagar',
        description: 'Satu pagar, satu kebersamaan. Aplikasi pengelolaan perumahan.',
        lang: 'id',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        display_override: ['standalone', 'minimal-ui'],
        theme_color: '#08614F',
        background_color: '#FAF8F5',
        categories: ['lifestyle', 'utilities'],
        shortcuts: [
          { name: 'Tagihan', url: '/tagihan', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Darurat', url: '/darurat', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Tamu', url: '/tamu', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Notifikasi', url: '/notifikasi', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        importScripts: ['push-handler.js'],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,mp3}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/rest\//, /^\/auth\//, /^\/functions\//],
        runtimeCaching: [
          {
            urlPattern: /\/storage\/v1\/object\/(?:sign|public)\/media\//i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'wk-media-images',
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24 * 7,
              },
            },
          },
          {
            urlPattern: /\/rest\/v1\/(?:bills|bill_items|announcements|estates|rts|blocks|units)(?:\?|$)/i,
            method: 'GET',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'wk-rest-read',
              networkTimeoutSeconds: 3,
              expiration: {
                maxEntries: 40,
                maxAgeSeconds: 60 * 60 * 24,
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@supabase/')) return 'vendor-supabase';
          if (id.includes('node_modules/@tanstack/')) return 'vendor-tanstack';
          if (id.includes('node_modules/react-dom/') || id.includes('node_modules/react/')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/i18next') || id.includes('node_modules/react-i18next')) {
            return 'vendor-i18n';
          }
          if (id.includes('node_modules/react-aria') || id.includes('node_modules/@react-aria') || id.includes('node_modules/@heroui/')) return 'vendor-heroui';
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
});
