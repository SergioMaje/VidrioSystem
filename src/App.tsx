import { useEffect } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from '@/providers/AuthProvider'
import { AppRoutes } from '@/routes/index'
import { Toaster } from '@/components/ui/toaster'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      retry: 1,
    },
  },
})

/** La app de las vidrierías, con sesión y datos. Se descarga aparte de la página pública (main.tsx). */
export default function App() {
  // El título largo de index.html es para los buscadores.
  useEffect(() => { document.title = 'VidrioSystem' }, [])
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppRoutes />
        <Toaster />
      </AuthProvider>
    </QueryClientProvider>
  )
}
