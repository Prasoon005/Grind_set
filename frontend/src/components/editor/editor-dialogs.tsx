"use client";

import { Pause, Pencil, Play, Plus, Rewind, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import type { CodeTemplate, Lang, Snapshot } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { CodeEditor } from "./code-editor";

const LANG_LABEL: Record<Lang, string> = { cpp: "C++", java: "Java", python: "Python" };

/* ---------------- template vault ---------------- */
export function TemplatesDialog({ open, onClose, language, onInsert }: { open: boolean; onClose: () => void; language: Lang; onInsert: (code: string) => void }) {
  const { data, mutate } = useApi<CodeTemplate[]>(open ? "/templates" : null);
  const [editing, setEditing] = useState<Partial<CodeTemplate> | null>(null);
  const [busy, setBusy] = useState(false);
  const list = (data ?? []).filter((t) => t.language === language);

  async function save() {
    if (!editing) return;
    setBusy(true);
    try {
      const body = { name: editing.name, shortcut: editing.shortcut, language, code: editing.code, description: editing.description || null };
      await api(editing.id ? `/templates/${editing.id}` : "/templates", { method: editing.id ? "PUT" : "POST", body });
      await mutate();
      setEditing(null);
      toast.success("Template saved. Type its shortcut in the editor.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    await api(`/templates/${id}`, { method: "DELETE" });
    void mutate();
  }

  return (
    <Dialog open={open} onClose={onClose} title="Template vault" description={`Your ${LANG_LABEL[language]} templates. Type a shortcut in the editor to insert it.`} className="max-w-2xl">
      {editing ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="tname">
              <Input id="tname" value={editing.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Fenwick tree" />
            </Field>
            <Field label="Shortcut" htmlFor="tshort">
              <Input id="tshort" value={editing.shortcut ?? ""} onChange={(e) => setEditing({ ...editing, shortcut: e.target.value.replace(/[^A-Za-z0-9_]/g, "") })} placeholder="fenwick" className="font-mono" />
            </Field>
          </div>
          <Field label="Description" htmlFor="tdesc">
            <Input id="tdesc" value={editing.description ?? ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} placeholder="1-indexed, point update, prefix sum" />
          </Field>
          <div className="h-64 overflow-hidden rounded-2xl border border-input">
            <CodeEditor language={language} value={editing.code ?? ""} onChange={(v) => setEditing((e) => ({ ...e, code: v }))} fontSize={12} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button size="sm" loading={busy} disabled={!editing.name || !editing.shortcut || !editing.code} onClick={save}>
              Save template
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {list.map((t) => (
            <div key={t.id} className="group flex items-center gap-3 rounded-2xl bg-foreground/[0.04] px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium">
                  {t.name} <code className="rounded bg-keyword/15 px-1.5 py-0.5 font-mono text-[11px] text-keyword">{t.shortcut}</code>
                </p>
                {t.description && <p className="truncate text-xs text-muted-foreground">{t.description}</p>}
              </div>
              <Button
                size="sm"
                variant="glass"
                onClick={() => {
                  onInsert(t.code);
                  onClose();
                }}
              >
                Insert
              </Button>
              <button onClick={() => setEditing(t)} className="rounded-full p-1.5 text-muted-foreground hover:text-foreground" aria-label="Edit">
                <Pencil className="size-3.5" />
              </button>
              <button onClick={() => remove(t.id)} className="rounded-full p-1.5 text-muted-foreground hover:text-destructive" aria-label="Delete">
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
          {data && list.length === 0 && <p className="py-4 text-center font-mono text-xs text-muted-foreground">no {LANG_LABEL[language]} templates yet</p>}
          <Button variant="outline" size="sm" className="mt-2" onClick={() => setEditing({ code: "", name: "", shortcut: "" })}>
            <Plus /> New template
          </Button>
        </div>
      )}
    </Dialog>
  );
}

/* ---------------- solve replay ---------------- */
export function ReplayDialog({ open, onClose, problemId }: { open: boolean; onClose: () => void; problemId: string }) {
  const { data } = useApi<Snapshot[]>(open ? `/snapshots?problem_id=${problemId}` : null, { revalidateOnMount: true });
  const snaps = useMemo(() => data ?? [], [data]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const idx = Math.min(i, Math.max(0, snaps.length - 1));

  // Playback stops by itself at the last snapshot.
  const isPlaying = playing && idx < snaps.length - 1;
  useEffect(() => {
    if (!isPlaying) return;
    const t = setTimeout(() => setI((x) => x + 1), 350);
    return () => clearTimeout(t);
  }, [isPlaying, idx]);

  const cur = snaps[idx];

  return (
    <Dialog open={open} onClose={onClose} title="Solve replay" description="Watch how you wrote this solution, snapshot by snapshot." className="max-w-3xl">
      {!data ? (
        <div className="h-72 skeleton rounded-2xl" />
      ) : snaps.length === 0 ? (
        <p className="py-10 text-center font-mono text-sm text-muted-foreground">
          <span className="text-function">&gt;</span> no snapshots yet. Code a bit in the editor and they get saved automatically.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="h-80 overflow-hidden rounded-2xl border border-input">
            <CodeEditor language={cur.language} value={cur.code} readOnly fontSize={12} />
          </div>
          <div className="flex items-center gap-3">
            <Button size="icon" variant="glass" onClick={() => setI(0)} aria-label="Restart">
              <Rewind />
            </Button>
            <Button
              size="icon"
              onClick={() => {
                if (idx >= snaps.length - 1) {
                  setI(0);
                  setPlaying(true);
                } else setPlaying(!isPlaying);
              }}
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? <Pause /> : <Play />}
            </Button>
            <input type="range" min={0} max={snaps.length - 1} value={idx} onChange={(e) => setI(Number(e.target.value))} className="flex-1 accent-[var(--primary)]" aria-label="Snapshot" />
            <span className={cn("w-40 text-right font-mono text-[11px] text-muted-foreground")}>
              {idx + 1}/{snaps.length} · {new Date(cur.created_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </span>
          </div>
        </div>
      )}
    </Dialog>
  );
}
