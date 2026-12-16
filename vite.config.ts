import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ command }) => ({
  base: "/Countdown/",
  server: {
    host: true,
    port: 5173,
    allowedHosts: true,
  },
  plugins: [
    react(),
    tailwindcss(),
    ...(command === "serve" ? [basicSsl()] : []),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/icon-192.png", "icons/icon-512.png"],
      manifest: {
        name: "Acasă OS",
        short_name: "Acasă OS",
        description: "Nuestro hogar y vida en pareja",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#F2F2F7",
        theme_color: "#F2F2F7",
        icons: [
          {
            src: "icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
          },
        ],
        shortcuts: [
          {
            name: "Lista de la compra",
            short_name: "Compra",
            description: "Abrir la lista compartida del súper",
            url: "./#/hogar?tab=compra",
            icons: [
              {
                src: "icons/icon-192.png",
                sizes: "192x192",
                type: "image/png",
              },
            ],
          },
          {
            name: "La Palabra del Día",
            short_name: "Palabra",
            description: "Jugar el reto diario en pareja",
            url: "./#/ocio",
            icons: [
              {
                src: "icons/icon-192.png",
                sizes: "192x192",
                type: "image/png",
              },
            ],
          },
          {
            name: "Recuerdos",
            short_name: "Recuerdos",
            description: "Abrir vuestra galería compartida",
            url: "./#/nosotros?tab=recuerdos",
            icons: [
              {
                src: "icons/icon-192.png",
                sizes: "192x192",
                type: "image/png",
              },
            ],
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        globPatterns: ["**/*.{js,css,html,ico,svg,woff2}", "icons/*.png"],
        globIgnores: ["**/legacy/**", "**/videos/**", "**/fotos/**"],
        navigateFallbackDenylist: [/\/legacy\//, /\/videos\//, /\/fotos\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/rest\/v1\/.*/i,
            handler: "NetworkOnly",
            options: {
              fetchOptions: {
                cache: "no-store",
              },
            },
          },
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/auth\/v1\/.*/i,
            handler: "NetworkOnly",
            options: {
              fetchOptions: {
                cache: "no-store",
              },
            },
          },
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i,
            handler: "NetworkOnly",
          },
          {
            urlPattern: /^https:\/\/formspree\.io\/.*/i,
            handler: "NetworkOnly",
          },
        ],
      },
    }),
  ],
}));
