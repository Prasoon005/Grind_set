import { ExternalLink } from "lucide-react";
import { DIFFICULTY, PLATFORMS } from "@/lib/problem-meta";
import type { Difficulty, Platform } from "@/lib/types";
import { cn } from "@/lib/utils";

export function DifficultyBadge({ difficulty, rating }: { difficulty: Difficulty | null; rating?: number | null }) {
  if (!difficulty) return <span className="font-mono text-[11px] text-muted-foreground">—</span>;
  const d = DIFFICULTY[difficulty];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-medium", d.className)}>
      {d.label}
      {rating ? <span className="opacity-70">· {rating}</span> : null}
    </span>
  );
}

export function PlatformLink({ platform, url }: { platform: Platform; url: string }) {
  const p = PLATFORMS[platform];
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={`Open on ${p.label}`}
      className="group/pl inline-flex items-center gap-1.5 rounded-full border border-[var(--glass-border)] bg-foreground/[0.03] px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-all duration-200 hover:-translate-y-px hover:text-foreground"
      style={{ ["--pc" as string]: p.color }}
    >
      <span className="size-1.5 rounded-full bg-[var(--pc)] shadow-[0_0_8px_var(--pc)]" />
      {p.label}
      <ExternalLink className="size-3 opacity-0 transition-opacity group-hover/pl:opacity-70" />
    </a>
  );
}

export function PlatformDot({ platform }: { platform: Platform }) {
  return <span className="size-2 rounded-full" style={{ background: PLATFORMS[platform].color }} />;
}
