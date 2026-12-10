import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "pwa-icon-192.png", "pwa-icon-512.png"],
      manifest: {
        name: "MIYASHI - Marketplace Africaine",
        short_name: "MIYASHI",
        description: "La marketplace africaine qui connecte acheteurs, vendeurs, prestataires et freelances.",
        theme_color: "#0A0814",
        background_color: "#0A0814",
        display: "standalone",
        orientation: "portrait-primary",
        scope: "/",
        start_url: "/",
        categories: ["shopping", "business", "lifestyle"],
        icons: [
          {
            src: "/pwa-icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-icon-512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "/pwa-icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        // Lighter install on phones: charts, maps and admin screens are not downloaded up front;
        // they are fetched (then kept) the first time they are opened.
        globIgnores: ["**/vendor-charts-*.js", "**/vendor-map-*.js", "**/Admin*.js"],
        navigateFallbackDenylist: [/^\/oauth\//],
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            // Code files have a content hash in their name: once fetched they never change.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/assets/") && /\.(js|css)$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "app-chunks", expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 60 } },
          },
          {
            // Only the public catalogue: never cache private data (wallet, orders, messages) on the device.
            urlPattern: /^https:\/\/.*supabase.*\/rest\/v1\/(products|product_variants|product_price_tiers|categories|services|shops|currencies|site_content|site_banners|feature_flags|delivery_zones|pickup_points|faq_items|legal_documents|news_posts|search_synonyms|geo_cities|reviews|jobs)\?/,
            // Online: always the network. Offline: the last catalogue seen (up to a week old).
            handler: "NetworkFirst",
            options: {
              cacheName: "supabase-api",
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 7 },
              networkTimeoutSeconds: 5,
            },
          },
          {
            urlPattern: /^https:\/\/.*supabase.*\/storage\/v1\/object\/public\//,
            handler: "CacheFirst",
            options: {
              cacheName: "supabase-storage",
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 7 },
            },
          },
          {
            // Map tiles (#43): keep the tiles already seen so the map still shows offline.
            // Only tiles the user actually viewed are stored (no bulk prefetch, per the OSM tile policy).
            urlPattern: /^https:\/\/[abc]\.tile\.openstreetmap\.org\//,
            handler: "CacheFirst",
            options: { cacheName: "osm-tiles", expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 14 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            // Product and catalogue photos (Unsplash URLs carry query strings).
            urlPattern: /^https:\/\/images\.unsplash\.com\//,
            handler: "CacheFirst",
            options: { cacheName: "unsplash-images", expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            // Same-origin images only: the service worker's fetches obey the CSP connect-src list.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\.(png|jpg|jpeg|webp|gif|svg|avif)$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "images-cache",
              expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\//,
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "google-fonts-stylesheets",
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\//,
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts-webfonts",
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ].filter(Boolean),
  build: {
    rolldownOptions: {
      output: {
        // Vendor groups. Dependencies are not pulled in recursively, so a library used by one heavy page
        // (charts, map) never drags shared code (react-dom, clsx…) into its chunk and onto every page.
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler|react-is|react-helmet-async|react-fast-compare|invariant|shallowequal)[\\/]/, priority: 40 },
            { name: 'vendor-router', test: /node_modules[\\/](react-router|react-router-dom|@remix-run)[\\/]/, priority: 30 },
            { name: 'vendor-supabase', test: /node_modules[\\/]@supabase[\\/]/, priority: 30 },
            { name: 'vendor-radix', test: /node_modules[\\/]@radix-ui[\\/]/, priority: 30 },
            { name: 'vendor-motion', test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/, priority: 30 },
            { name: 'vendor-query', test: /node_modules[\\/]@tanstack[\\/]/, priority: 30 },
            { name: 'vendor-charts', test: /node_modules[\\/](recharts|d3-[^\\/]+|victory[^\\/]*|internmap|decimal\.js-light|react-smooth|recharts-scale)[\\/]/, priority: 30 },
            { name: 'vendor-map', test: /node_modules[\\/](leaflet|react-leaflet|@react-leaflet)[\\/]/, priority: 30 },
            { name: 'vendor-forms', test: /node_modules[\\/](react-hook-form|@hookform|zod)[\\/]/, priority: 30 },
            { name: 'vendor-date', test: /node_modules[\\/]date-fns[\\/]/, priority: 30 },
            { name: 'vendor-misc-ui', test: /node_modules[\\/](cmdk|sonner|vaul|embla-carousel[^\\/]*)[\\/]/, priority: 30 },
          ],
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime"],
  },
}));
