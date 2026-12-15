import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
// The console-stripping plugin touches localStorage when imported, which the
// preview config loader does not support, so it is only loaded for production builds.
export default defineConfig(async ({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    mode === 'development' &&
    componentTagger(),
    mode === 'production' && (await import("vite-plugin-remove-console")).default(),
    // Driver screens only (/driver/): lets a driver reopen the app with no signal. Registered solely by
    // src/lib/driverApp/offlineShell.ts; office and customer pages are outside its scope and always load fresh.
    mode === 'production' && (await import("vite-plugin-pwa")).VitePWA({
      registerType: "autoUpdate",
      injectRegister: null,
      manifest: false,
      filename: "sw.js",
      scope: "/driver/",
      devOptions: { enabled: false },
      workbox: {
        globPatterns: ["assets/**/*.{js,css,woff2}", "leaflet/*.png"],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [{
          urlPattern: ({ request, url }) => request.mode === "navigate" && !url.pathname.startsWith("/~oauth"),
          handler: "NetworkFirst",
          options: { cacheName: "driver-pages", networkTimeoutSeconds: 5, matchOptions: { ignoreSearch: true } },
        }],
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    // Safari 14 is the oldest realistic target for customers on older iPhones.
    target: "es2019",
    // Keep heavy libraries out of the first download so a customer opening a
    // tracking or availability link doesn't fetch the whole portal.
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom", "react-router-dom"],
          "vendor-map": ["leaflet", "react-leaflet"],
          "vendor-charts": ["recharts"],
          "vendor-supabase": ["@supabase/supabase-js"],
        },
      },
    },
  },
}));
