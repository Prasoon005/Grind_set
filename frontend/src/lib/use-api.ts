"use client";

import useSWR, { type SWRConfiguration } from "swr";
import useSWRInfinite from "swr/infinite";
import { api } from "./api";
import { useAuth } from "./auth";

const fetcher = <T,>(path: string) => api<T>(path);

/** Authenticated GET with caching. Pass `null` to skip. Waits for the session before fetching. */
export function useApi<T>(path: string | null, config?: SWRConfiguration<T>) {
  const { status } = useAuth();
  return useSWR<T>(status === "authenticated" ? path : null, fetcher, {
    revalidateOnFocus: false,
    keepPreviousData: true,
    ...config,
  });
}

/** Paged list ("load more"). `basePath` must already contain its query string (or none). */
export function useApiPages<T extends { items: unknown[]; total: number }>(basePath: string | null, pageSize = 30) {
  const { status } = useAuth();
  const swr = useSWRInfinite<T>(
    (index, prev) => {
      if (status !== "authenticated" || basePath === null) return null;
      if (prev && prev.items.length < pageSize) return null;
      const sep = basePath.includes("?") ? "&" : "?";
      return `${basePath}${sep}page=${index + 1}&page_size=${pageSize}`;
    },
    fetcher,
    { revalidateOnFocus: false, revalidateFirstPage: false, keepPreviousData: true },
  );
  const items = (swr.data ?? []).flatMap((p) => p.items) as T["items"];
  const total = swr.data?.[0]?.total ?? 0;
  const loadingMore = swr.isValidating && swr.size > (swr.data?.length ?? 0);
  return { ...swr, items, total, hasMore: items.length < total, loadingMore, loadMore: () => swr.setSize(swr.size + 1) };
}

export function qs(params: Record<string, string | string[] | null | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === "") continue;
    if (Array.isArray(v)) v.forEach((x) => sp.append(k, x));
    else sp.set(k, v);
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}
