import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './auth/AuthProvider'
import { ToastProvider } from './components/Toast'
import { AppError } from './lib/errors'
import { supabase } from './lib/supabase'
import './index.css'

const SESSION_EXPIRED_FLAG = 'kf.sessionExpired'

function handleGlobalError(error: unknown) {
  if (error instanceof AppError && (error.code === 'session_expired' || error.code === 'unauthenticated')) {
    localStorage.setItem(SESSION_EXPIRED_FLAG, '1')
    void supabase.auth.signOut({ scope: 'local' })
  }
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleGlobalError }),
  mutationCache: new MutationCache({ onError: handleGlobalError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      // Retry only transient network problems, never permission or validation errors.
      retry: (count, error) => error instanceof AppError && error.code === 'network' && count < 2,
    },
    mutations: { retry: false },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
