"use client";

import { Layers } from "lucide-react";
import { Suspense, useMemo } from "react";
import { AddProblemButton } from "@/components/problems/add-problem";
import { FilterBar } from "@/components/problems/filter-bar";
import { ProblemList } from "@/components/problems/problem-list";
import { problemsPath, useFilters } from "@/components/problems/use-filters";
import { PopoverSelect } from "@/components/ui/popover-select";
import { useAuth } from "@/lib/auth";
import { fmt } from "@/lib/problem-meta";
import type { SeedList, TopicNode } from "@/lib/types";
import { useApi } from "@/lib/use-api";

function BankView() {
  const { user } = useAuth();
  const { filters, set, clear, activeCount } = useFilters("frequency");
  const { data: topics } = useApi<TopicNode[]>("/topics");
  const { data: lists } = useApi<SeedList[]>("/lists");

  const topicOptions = useMemo(
    () =>
      (topics ?? []).flatMap((t) => [
        { value: t.slug, label: t.name, hint: fmt.format(t.total) },
        ...t.children.map((c) => ({ value: c.slug, label: `  ${t.name} › ${c.name}`, hint: fmt.format(c.total) })),
      ]),
    [topics],
  );
  const listName = lists?.find((l) => l.slug === filters.list)?.name;

  if (!user) return null;

  return (
    <div className="space-y-4 pt-2">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs text-comment">{"// every problem, every platform"}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{listName ?? "Problem bank"}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {listName ? "Curated list, in its original order when sorted by ladder." : "Duplicates across platforms are merged: one problem, all its links."}
          </p>
        </div>
        <AddProblemButton />
      </section>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="xl:glass xl:sticky xl:top-20 xl:z-10 xl:rounded-3xl xl:p-4">
      <FilterBar
        stacked
        filters={filters}
        set={set}
        clear={clear}
        activeCount={activeCount + (filters.topic ? 1 : 0)}
        extra={
          <PopoverSelect
            className="w-56 xl:w-full"
            value={filters.topic}
            onChange={(v) => set({ topic: v })}
            options={topicOptions}
            placeholder="Any topic"
            searchable
            icon={<Layers className="size-3.5 shrink-0" />}
          />
        }
      />

        </aside>
        <div className="min-w-0">
          <ProblemList path={problemsPath(filters, filters.topic)} ladder={filters.sort === "ladder" && !!filters.topic} showTopics />
        </div>
      </div>
    </div>
  );
}

export default function ProblemsPage() {
  return (
    <Suspense>
      <BankView />
    </Suspense>
  );
}
