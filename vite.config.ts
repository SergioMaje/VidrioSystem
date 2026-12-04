import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    // Cloudflare Workers (con el dominio vidriosystem.co) y el contenedor sirven la app en la
    // raiz. VITE_BASE_PATH queda para el caso de servirla bajo un subdirectorio.
    base: process.env.VITE_BASE_PATH ?? '/',
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 5180,
      strictPort: true,
      // Para probar desde el celular en la misma red: la base local (127.0.0.1) no se ve
      // desde otro aparato, así que Vite le pasa las peticiones. Ver src/lib/supabase.ts.
      proxy: env.VITE_SUPABASE_URL
        ? {
            '/supabase-local': {
              target: env.VITE_SUPABASE_URL,
              changeOrigin: true,
              ws: true,
              rewrite: (ruta) => ruta.replace(/^\/supabase-local/, ''),
            },
          }
        : undefined,
    },
  }
})
