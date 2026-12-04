"use client";

/** Your own video links for a problem or topic, with jump-to timestamps. Links only, no embeds. */
import { Plus, Trash2, Video } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import type { VideoLink } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const field = "w-full rounded-2xl border border-input bg-[var(--glass-fill)] px-3.5 py-2 text-sm outline-none placeholder:text-muted-foreground/55 focus-visible:border-primary/60";

/** "1:02:03 label" or "12:30 label" per line. */
function parseTimestamps(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})\s*[-–]?\s*(.*)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ t: Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]), label: m[4] || "moment" }));
}

const clock = (s: number) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ""}${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

function jumpTo(url: string, seconds: number) {
  try {
    const u = new URL(url);
    if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(u.hostname)) u.searchParams.set("t", `${seconds}s`);
    else u.hash = `t=${seconds}`;
    return u.toString();
  } catch {
    return url;
  }
}

export function Videos({ problemId, topicSlug }: { problemId?: string; topicSlug?: string }) {
  const query = problemId ? `problem_id=${problemId}` : `topic=${topicSlug}`;
  const { data, mutate } = useApi<VideoLink[]>(`/videos?${query}`, { keepPreviousData: false });
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ url: "", title: "", times: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.detail : "Couldn't save");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/videos", {
        method: "POST",
        body: { problem_id: problemId ?? null, topic_slug: topicSlug ?? null, url: form.url, title: form.title, timestamps: parseTimestamps(form.times), notes: form.notes || null },
      });
      await mutate();
      setForm({ url: "", title: "", times: "", notes: "" });
      setAdding(false);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <p className="mr-auto flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Video className="size-3.5" /> {"Videos"}
        </p>
        <Button size="sm" variant="ghost" onClick={() => setAdding((a) => !a)}>
          <Plus /> {adding ? "Cancel" : "Add video"}
        </Button>
      </div>
      {adding && (
        <form onSubmit={save} className="space-y-2">
          <input required type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://youtube.com/watch?v=..." aria-label="Video link" className={field} />
          <input required maxLength={256} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title" aria-label="Video title" className={field} />
          <textarea rows={3} value={form.times} onChange={(e) => setForm({ ...form, times: e.target.value })} placeholder={"Timestamps, one per line\n02:15 key idea\n11:40 code"} aria-label="Timestamps" className={`${field} font-mono !text-xs`} />
          <textarea rows={2} maxLength={10_000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes (optional)" aria-label="Video notes" className={field} />
          <Button type="submit" size="sm" loading={busy}>
            Save video
          </Button>
        </form>
      )}
      {data?.map((v) => (
        <article key={v.id} className="rounded-2xl bg-foreground/[0.04] p-3">
          <div className="flex items-start gap-2">
            <a href={v.url} target="_blank" rel="noopener noreferrer" className="mr-auto min-w-0 break-words text-sm font-medium hover:text-primary">
              {v.title}
            </a>
            <button onClick={() => toast("Remove this video?", { action: { label: "Remove", onClick: () => void api(`/videos/${v.id}`, { method: "DELETE" }).then(() => mutate(), fail) } })} className="rounded-full p-1 text-muted-foreground hover:text-destructive" aria-label={`Remove ${v.title}`}>
              <Trash2 className="size-3.5" />
            </button>
          </div>
          {v.timestamps.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 text-xs">
              {v.timestamps.map((t, i) => (
                <li key={i}>
                  <a href={jumpTo(v.url, t.t)} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    <span className="mr-2 figures text-function">{clock(t.t)}</span>
                    {t.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {v.notes && <p className="mt-1.5 whitespace-pre-wrap text-xs text-muted-foreground">{v.notes}</p>}
        </article>
      ))}
    </section>
  );
}
