"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import { qs } from "@/lib/use-api";
import type { Difficulty, Platform } from "@/lib/types";

export type Filters = {
  difficulty: Difficulty[];
  platform: Platform[];
  status: string | null;
  company: string | null;
  list: string | null;
  sort: string;
  q: string;
  free: boolean; // hide LeetCode Premium
  sub: string | null; // sub-pattern on topic pages
  topic: string | null; // topic on the bank page
};

const KEYS = ["difficulty", "platform", "status", "company", "list", "sort", "q", "free", "sub", "topic"] as const;

/** Filters live in the URL so a filtered view can be shared or bookmarked. */
export function useFilters(defaultSort = "ladder") {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const filters = useMemo<Filters>(
    () => ({
      difficulty: sp.getAll("difficulty") as Difficulty[],
      platform: sp.getAll("platform") as Platform[],
      status: sp.get("status"),
      company: sp.get("company"),
      list: sp.get("list"),
      sort: sp.get("sort") ?? defaultSort,
      q: sp.get("q") ?? "",
      free: sp.get("free") === "1",
      sub: sp.get("sub"),
      topic: sp.get("topic"),
    }),
    [sp, defaultSort],
  );

  const set = useCallback(
    (patch: Partial<Filters>) => {
      const next = { ...filters, ...patch };
      const params: Record<string, string | string[] | null> = {};
      for (const k of KEYS) {
        const v = next[k];
        params[k] = k === "sort" && v === defaultSort ? null : k === "free" ? (v ? "1" : null) : (v as string | string[] | null);
      }
      router.replace(`${pathname}${qs(params)}`, { scroll: false });
    },
    [filters, router, pathname, defaultSort],
  );

  const activeCount =
    filters.difficulty.length + filters.platform.length + (filters.status ? 1 : 0) + (filters.company ? 1 : 0) + (filters.list ? 1 : 0) + (filters.q ? 1 : 0) + (filters.free ? 1 : 0);

  const clear = useCallback(
    () => set({ difficulty: [], platform: [], status: null, company: null, list: null, q: "", free: false, topic: null, sort: defaultSort }),
    [set, defaultSort],
  );

  return { filters, set, clear, activeCount };
}

/** API query string for /problems from filters. */
export function problemsPath(f: Filters, topic: string | null) {
  return `/problems${qs({
    topic,
    difficulty: f.difficulty,
    platform: f.platform,
    status: f.status,
    company: f.company,
    list: f.list,
    sort: f.sort,
    q: f.q.trim() || null,
    free: f.free ? "true" : null,
  })}`;
}
