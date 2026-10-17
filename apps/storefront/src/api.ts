import { HaloraApiClient } from '@halora/api-client';
import { QueryClient } from '@tanstack/react-query';

// Web Locks serialize cookie rotation across tabs without exposing refresh tokens.
// Sessions require a secure context (HTTPS in production, localhost in development).
export async function sessionLock<T>(action: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return Promise.reject(new Error('Vui lòng dùng trình duyệt hỗ trợ Web Locks qua HTTPS hoặc localhost để đăng nhập.'));
  return await navigator.locks.request('halora-customer-session', action);
}

export const queryClient = new QueryClient({ defaultOptions: {
  queries: { retry: 1, refetchOnWindowFocus: true }, mutations: { retry: false },
} });

export const api = new HaloraApiClient({
  baseUrl: import.meta.env.VITE_API_BASE_URL || new URL('/api/v1', window.location.origin).href,
  realm: 'CUSTOMER', customerSessionTransport: 'COOKIE', customerSessionLock: sessionLock,
  onUnauthenticated: () => window.dispatchEvent(new Event('halora:unauthenticated')),
});
