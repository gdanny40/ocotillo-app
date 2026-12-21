import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered in src/main.tsx so a new deploy reloads open copies of the app.
      injectRegister: false,
      includeAssets: ['brand/*.svg', 'icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'Ocotillo Dance Company',
        short_name: 'Ocotillo',
        description: 'Member hub for Ocotillo Dance Company dancers and families.',
        theme_color: '#100F10',
        background_color: '#100F10',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        // Cache the public app shell and static assets only. Never cache API or
        // Supabase responses: those hold private member data.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: []
      }
    })
  ]
})
