"use client";

/** Share a problem with a friend, and the site feedback form. */
import { MessageSquarePlus, Share2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { Message } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Avatar, displayName, fail, field, useFriends } from "./people";

const area = "w-full resize-y rounded-2xl border border-input bg-[var(--glass-fill)] px-4 py-3 text-sm outline-none placeholder:text-muted-foreground/55 focus-visible:border-primary/60";

function ShareForm({ problemId, onDone }: { problemId: string; onDone: () => void }) {
  const { data } = useFriends();
  const [friend, setFriend] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      toast.success((await api<Message>("/shares", { method: "POST", body: { friend_id: friend, problem_id: problemId, message: message || null } })).message);
      onDone();
    } catch (err) {
      fail(err);
      setBusy(false);
    }
  }

  if (data && data.friends.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        No friends yet.{" "}
        <Link href="/leagues?tab=friends" className="text-primary hover:underline" onClick={onDone}>
          Add one first
        </Link>
        .
      </p>
    );
  return (
    <form onSubmit={send} className="space-y-3">
      <ul className="max-h-56 space-y-1 overflow-y-auto">
        {data?.friends.map((f) => (
          <li key={f.user.id}>
            <button type="button" aria-pressed={friend === f.user.id} onClick={() => setFriend(f.user.id)} className={cn("flex w-full items-center gap-3 rounded-2xl p-2 text-left text-sm", friend === f.user.id ? "bg-primary/20" : "hover:bg-foreground/[0.06]")}>
              <Avatar user={f.user} size={30} /> {displayName(f.user)}
            </button>
          </li>
        ))}
      </ul>
      <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} placeholder="Add a note (optional)" aria-label="Note" className={cn(field, "w-full")} />
      <Button type="submit" className="w-full" loading={busy} disabled={!friend}>
        Share
      </Button>
    </form>
  );
}

export function ShareButton({ problemId, title }: { problemId: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="glass" onClick={() => setOpen(true)}>
        <Share2 /> Share
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Share with a friend" description={title}>
        <ShareForm problemId={problemId} onDone={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function FeedbackForm({ onDone }: { onDone: () => void }) {
  const pathname = usePathname();
  const [category, setCategory] = useState("idea");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      toast.success((await api<Message>("/feedback", { method: "POST", body: { category, message, page: pathname } })).message);
      onDone();
    } catch (err) {
      fail(err);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className="space-y-3">
      <div className="flex gap-1">
        {[
          ["bug", "Bug"],
          ["idea", "Idea"],
          ["other", "Other"],
        ].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)} className={cn("rounded-full px-3.5 py-1.5 text-sm", category === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {label}
          </button>
        ))}
      </div>
      <textarea required minLength={3} maxLength={4000} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What happened, or what would you like?" aria-label="Feedback" className={area} />
      <Button type="submit" className="w-full" loading={busy}>
        Send feedback
      </Button>
    </form>
  );
}

export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="Send feedback" title="Send feedback" className="hidden shrink-0 sm:inline-flex">
        <MessageSquarePlus />
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Feedback">
        <FeedbackForm onDone={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
