"use client";

import { Check, Link2, Loader2, RefreshCw, Unlink } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { chime, confetti } from "@/lib/feedback";
import { PLATFORMS } from "@/lib/problem-meta";
import { useTrack } from "@/lib/tracking";
import type { Platform, PlatformAccount, SyncResult } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const SYNCABLE: { platform: Platform; placeholder: string; note: string }[] = [
  { platform: "leetcode", placeholder: "leetcode.com/u/yourname or username", note: "New solves sync automatically (LeetCode shares your recent ~20 accepted)." },
  { platform: "codeforces", placeholder: "codeforces.com/profile/handle or handle", note: "Full accepted history is imported, including your heatmap." },
];

function ago(iso: string | null) {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/* ---------- auto sync ---------- */
let lastAutoSync = 0;
const AUTO_SYNC_GAP_MS = 45_000;

function announce(results: SyncResult[], settings: Parameters<typeof chime>[0]) {
  const fresh = results.filter((r) => r.new > 0);
  const total = fresh.reduce((a, r) => a + r.new, 0);
  if (!total) return 0;
  const where = fresh.map((r) => PLATFORMS[r.platform].label).join(" + ");
  toast.success(`Synced ${total} new solve${total > 1 ? "s" : ""} from ${where} ✓`);
  chime(settings);
  void confetti(undefined, total >= 3);
  return total;
}

/**
 * Syncs linked accounts when the app opens and whenever you come back to the tab
 * (e.g. after submitting on LeetCode), at most every 45 s. Renders nothing.
 */
export function AutoSync() {
  const { user } = useAuth();
  const { data: accounts } = useApi<PlatformAccount[]>("/sync/accounts");
  const { refresh } = useTrack();
  const running = useRef(false);
  const has = (accounts?.length ?? 0) > 0;
  const settings = user?.settings;

  useEffect(() => {
    if (!has) return;
    const run = async () => {
      if (running.current || document.visibilityState !== "visible" || Date.now() - lastAutoSync < AUTO_SYNC_GAP_MS) return;
      running.current = true;
      lastAutoSync = Date.now();
      try {
        const res = await api<SyncResult[]>("/sync/run", { method: "POST" });
        announce(res, settings);
        void refresh();
      } catch {
        /* silent: rate limited or offline */
      } finally {
        running.current = false;
      }
    };
    void run();
    const onVis = () => void run();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [has, refresh, settings]);

  return null;
}

/* ---------- linking UI ---------- */
function AccountRow({ platform, placeholder, note, account, onChanged }: (typeof SYNCABLE)[number] & { account?: PlatformAccount; onChanged: () => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const p = PLATFORMS[platform];

  async function link(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    try {
      const a = await api<PlatformAccount>("/sync/accounts", { method: "PUT", body: { platform, handle: value } });
      toast.success(`Connected ${p.label} as ${a.handle}. Importing your solves...`);
      setValue("");
      onChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Couldn't connect");
    } finally {
      setBusy(false);
    }
  }

  async function unlink() {
    await api(`/sync/accounts/${platform}`, { method: "DELETE" });
    toast.success(`${p.label} disconnected`);
    onChanged();
  }

  const pending = account?.sync_status === "pending";

  return (
    <div className="rounded-2xl bg-foreground/[0.04] p-4">
      <div className="flex items-center gap-2.5">
        <span className="size-2.5 rounded-full" style={{ background: p.color, boxShadow: `0 0 10px ${p.color}` }} />
        <span className="font-medium">{p.label}</span>
        {account && (
          <span className="ml-auto flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
            {pending ? <Loader2 className="size-3 animate-spin" /> : account.sync_status === "error" ? <span className="size-1.5 rounded-full bg-destructive" /> : <Check className="size-3 text-string" />}
            {pending ? "importing..." : `synced ${ago(account.last_synced_at)}`}
          </span>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {account ? (
          <motion.div key="linked" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-3 flex items-center justify-between gap-3">
            <a
              href={platform === "leetcode" ? `https://leetcode.com/u/${account.handle}/` : `https://codeforces.com/profile/${account.handle}`}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate font-mono text-sm text-function hover:underline"
            >
              @{account.handle}
            </a>
            <Button variant="ghost" size="sm" onClick={unlink}>
              <Unlink /> Disconnect
            </Button>
          </motion.div>
        ) : (
          <motion.form key="form" onSubmit={link} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-3 flex gap-2">
            <label className="flex h-10 flex-1 items-center gap-2 rounded-xl border border-input bg-[var(--glass-fill)] px-3 focus-within:border-primary/60 focus-within:ring-4 focus-within:ring-primary/15">
              <Link2 className="size-4 shrink-0 text-muted-foreground" />
              <input value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} className="h-full w-full min-w-0 bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground/50" />
            </label>
            <Button type="submit" loading={busy} disabled={!value.trim()}>
              Connect
            </Button>
          </motion.form>
        )}
      </AnimatePresence>
      {account?.sync_status === "error" && account.sync_error ? (
        <p className="mt-2 text-xs text-destructive">Last sync failed: {account.sync_error}</p>
      ) : (
        <p className="mt-2 text-[11px] text-muted-foreground">{note}</p>
      )}
    </div>
  );
}

export function ConnectedAccounts({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const { refresh } = useTrack();
  const wasPending = useRef(false);
  const isPending = (list?: PlatformAccount[]) => list?.some((a) => a.sync_status === "pending") ?? false;
  // While a first import runs on the server, poll until it finishes, then refresh everything.
  const { data: accounts, mutate } = useApi<PlatformAccount[]>("/sync/accounts", {
    refreshInterval: (latest) => (isPending(latest) ? 3000 : 0),
    onSuccess: (latest) => {
      const now = isPending(latest);
      if (wasPending.current && !now) {
        void refresh();
        toast.success("Import finished ✓ Your solved problems are ticked off.");
      }
      wasPending.current = now;
    },
  });
  const [syncing, setSyncing] = useState(false);

  const changed = () => {
    void mutate();
    void refresh();
  };

  async function syncNow() {
    setSyncing(true);
    try {
      const res = await api<SyncResult[]>("/sync/run", { method: "POST" });
      lastAutoSync = Date.now();
      if (!announce(res, user?.settings)) {
        const err = res.find((r) => r.error);
        if (err) toast.error(`${PLATFORMS[err.platform].label}: ${err.error}`);
        else toast("Already up to date ✓");
      }
      changed();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className={cn("grid gap-3", !compact && "md:grid-cols-2")}>
        {SYNCABLE.map((s) => (
          <AccountRow key={s.platform} {...s} account={accounts?.find((a) => a.platform === s.platform)} onChanged={changed} />
        ))}
      </div>
      {(accounts?.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[11px] text-comment">{"// syncs when you come back to this tab, and every 4 hours"}</p>
          <Button variant="glass" size="sm" onClick={syncNow} loading={syncing}>
            {!syncing && <RefreshCw />} Sync now
          </Button>
        </div>
      )}
    </div>
  );
}
