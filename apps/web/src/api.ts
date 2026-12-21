import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Status } from '@newsroom/shared';

export const prefix = '/api/v1/news';

export async function api<T>(path: string, options?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  const response = await fetch(prefix + path, {
    method: options?.method ?? 'GET', signal: options?.signal,
    headers: options?.body instanceof FormData || options?.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options?.body instanceof FormData ? options.body : options?.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const localized = typeof payload?.message === 'string' && /[\u0600-\u06ff]/.test(payload.message);
    const fallback = response.status === 404 ? 'مورد درخواستی پیدا نشد.'
      : response.status === 504 ? 'زمان انتظار برای پاسخ سرور به پایان رسید. دوباره تلاش کنید.'
      : 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.';
    throw new Error(localized ? payload.message : fallback);
  }
  return response.json();
}

export function withQuery(path: string, values: object) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== '') query.set(key, String(value));
  return query.size ? path + '?' + query.toString() : path;
}

export function useNewsQuery<T>(path: string, key = path, enabled = true, interval?: number) {
  return useQuery({ queryKey: ['news', key], queryFn: ({ signal }) => api<T>(path, { signal }), enabled, refetchInterval: interval });
}

export function useNewsMutation<T = unknown, V = unknown>(path: string | ((value: V) => string), method = 'POST', getBody?: (value: V) => unknown, refresh = true) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (value: V) => api<T>(typeof path === 'string' ? path : path(value), { method, body: getBody ? getBody(value) : value }),
    onSuccess: () => { if (refresh) void queryClient.invalidateQueries({ queryKey: ['news'] }); },
  });
}

export const useStatus = () => useNewsQuery<Status>('/status', 'status', true, 15_000);
