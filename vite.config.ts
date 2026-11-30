import { defineConfig } from 'vite'
import path from 'path'
import { fileURLToPath } from 'url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { wp4EditorModules } from './utils/wp4-editor-modules.mjs'

const rootDir = path.dirname(fileURLToPath(import.meta.url))
const wp4Proxy = {
  '^/wp4/api$': {
    target: process.env.WP4_EDGE_ORIGIN || 'https://fkfwnkbzgktvhdbybgrw.supabase.co',
    changeOrigin: true,
    rewrite: () => '/functions/v1/wp4',
  },
}

function hasPackage(id: string, pkg: string) {
  return id.includes(`/node_modules/${pkg}/`)
}

function manualChunks(id: string) {
  if (!id.includes('node_modules')) return

  const normalizedId = id.replace(/\\/g, '/')

  if (
    ['react', 'react-dom', 'scheduler'].some((pkg) =>
      hasPackage(normalizedId, pkg),
    )
  ) {
    return 'vendor-react'
  }

  if (hasPackage(normalizedId, 'react-router')) {
    return 'vendor-router'
  }

  if (
    [
      '@supabase/supabase-js',
      '@supabase/auth-js',
      '@supabase/postgrest-js',
      '@supabase/realtime-js',
      '@supabase/storage-js',
      '@supabase/functions-js',
    ].some((pkg) => hasPackage(normalizedId, pkg))
  ) {
    return 'vendor-supabase'
  }

  if (
    [
      'lucide-react',
      're-resizable',
    ].some((pkg) => hasPackage(normalizedId, pkg))
  ) {
    return 'vendor-ui'
  }

  if (
    ['react-dnd', 'react-dnd-html5-backend', 'dnd-core'].some((pkg) =>
      hasPackage(normalizedId, pkg),
    )
  ) {
    return 'vendor-dnd'
  }

  return 'vendor'
}

export default defineConfig({
  server: { proxy: wp4Proxy },
  preview: { proxy: wp4Proxy },
  plugins: [
    wp4EditorModules(rootDir),
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used - do not remove them.
    react(),
    tailwindcss(),
    {
      name: 'wp4-independent-pages',
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          const pathname = (request.url || '').split('?')[0];
          if ((pathname === '/wp4' || pathname.startsWith('/wp4/')) && request.headers.accept?.includes('text/html')) {
            request.url = '/wp4/index.html';
          }
          next();
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((request, _response, next) => {
          const pathname = (request.url || '').split('?')[0];
          if ((pathname === '/wp4' || pathname.startsWith('/wp4/')) && request.headers.accept?.includes('text/html')) {
            request.url = '/wp4/index.html';
          }
          next();
        });
      },
    },
  ],
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(rootDir, './src'),
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(rootDir, 'index.html'),
        wp4: path.resolve(rootDir, 'wp4/index.html'),
      },
      output: {
        manualChunks,
      },
    },
  },

  // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
  assetsInclude: ['**/*.svg', '**/*.csv'],
})
