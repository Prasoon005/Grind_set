"use client";

/** Friends (requests, chat, shared problems) and leagues. */
import { ArrowLeft, Copy, Crown, LogOut, Send, Swords, UserMinus, UserPlus } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import { DifficultyBadge } from "@/components/problems/badges";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ChatMessage, Friends, League, LeagueSummary, Message, PublicUser, SharedProblem } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn, initials } from "@/lib/utils";

export const field = "h-10 min-w-0 flex-1 rounded-full border border-input bg-[var(--glass-fill)] px-4 text-sm outline-none placeholder:text-muted-foreground/55 focus-visible:border-primary/60";
export const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.detail : "Something went wrong");
export const displayName = (u: PublicUser) => u.display_name || u.username;
export const useFriends = () => useApi<Friends>("/friends", { refreshInterval: 30_000, revalidateOnMount: true });

export function Avatar({ user, size = 36 }: { user: PublicUser; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-keyword/80 to-function/80 font-mono text-xs font-semibold text-white" style={{ width: size, height: size }} aria-hidden>
      {initials(displayName(user))}
    </span>
  );
}

/* ---------------- chat ---------------- */
function Chat({ friend, onBack }: { friend: PublicUser; onBack: () => void }) {
  const { user } = useAuth();
  const { data: messages, mutate } = useApi<ChatMessage[]>(`/chat/${friend.id}`, { refreshInterval: 10_000, keepPreviousData: false, revalidateOnMount: true });
  const { mutate: mutateAll } = useSWRConfig();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const count = messages?.length ?? 0;

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
    if (count) void mutateAll((k) => typeof k === "string" && /\/(social\/inbox|friends)/.test(k)); // read now
  }, [count, mutateAll]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const m = await api<ChatMessage>(`/chat/${friend.id}`, { method: "POST", body: { body: text } });
      setText("");
      await mutate((all) => [...(all ?? []), m], { revalidate: false });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <GlassCard className="flex h-[70dvh] min-h-96 flex-col overflow-hidden">
      <div className="flex items-center gap-3 border-b px-4 py-3">
        <button onClick={onBack} className="rounded-full p-1.5 text-muted-foreground hover:bg-foreground/[0.06] lg:hidden" aria-label="Back to friends">
          <ArrowLeft className="size-4" />
        </button>
        <Avatar user={friend} />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{displayName(friend)}</p>
          <p className="font-mono text-[11px] text-muted-foreground">@{friend.username} · Lv {friend.level}</p>
        </div>
      </div>
      <div ref={box} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">
        {messages?.length === 0 && <p className="py-8 text-center font-mono text-xs text-muted-foreground">{"> say hi."}</p>}
        {messages?.map((m) => (
          <div key={m.id} className={cn("w-fit max-w-[80%] rounded-2xl px-3.5 py-2 text-sm", m.sender_id === user?.id ? "ml-auto bg-primary/20" : "bg-foreground/[0.07]")}>
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
            <p className="mt-0.5 text-right font-mono text-[10px] text-muted-foreground">{new Date(m.created_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</p>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="flex gap-2 border-t p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Message..." aria-label="Message" className={field} />
        <Button type="submit" size="icon" loading={busy} disabled={!text.trim()} aria-label="Send">
          {!busy && <Send />}
        </Button>
      </form>
    </GlassCard>
  );
}

function SharedWithMe() {
  const { data } = useApi<SharedProblem[]>("/shares", { revalidateOnMount: true });
  if (!data?.length) return null;
  return (
    <GlassCard className="p-5">
      <h2 className="mb-3 font-semibold tracking-tight">Shared with you</h2>
      <ul className="space-y-2">
        {data.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-foreground/[0.04] px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">
                {s.title} {s.unread && <span className="ml-1 rounded-full bg-primary/20 px-1.5 font-mono text-[10px] text-primary">new</span>}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                from {displayName(s.from_user)}
                {s.message ? `: “${s.message}”` : ""}
              </p>
            </div>
            <DifficultyBadge difficulty={s.difficulty} />
            <Button asChild size="sm" variant="glass">
              <Link href={`/editor?problem=${s.problem_id}`}>Open</Link>
            </Button>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

export function FriendsTab({ chatWith }: { chatWith: string | null }) {
  const router = useRouter();
  const { user } = useAuth();
  const { data, mutate } = useFriends();
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const active = data?.friends.find((f) => f.user.id === chatWith);
  const open = (id: string | null) => router.replace(`/leagues?tab=friends${id ? `&chat=${id}` : ""}`, { scroll: false });

  async function act(action: () => Promise<Message>) {
    try {
      toast.success((await action()).message);
      await mutate();
    } catch (e) {
      fail(e);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await act(() => api<Message>("/friends", { method: "POST", body: { username } }));
    setUsername("");
    setBusy(false);
  }

  if (!data) return <Skeleton className="h-64 rounded-3xl" />;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[380px_1fr]">
      <div className={cn("space-y-4", active && "hidden lg:block")}>
        <GlassCard className="space-y-3 p-5">
          <form onSubmit={add} className="flex gap-2">
            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Friend's username" aria-label="Friend's username" minLength={2} required className={field} />
            <Button type="submit" loading={busy}>
              {!busy && <UserPlus />} Add
            </Button>
          </form>
          <p className="font-mono text-[11px] text-comment">{`// your username: @${user?.username}`}</p>

          {data.incoming.map((r) => (
            <div key={r.request_id} className="flex items-center gap-2 rounded-2xl bg-primary/10 p-2.5">
              <Avatar user={r.user} size={32} />
              <span className="min-w-0 flex-1 truncate text-sm">{displayName(r.user)} wants to connect</span>
              <Button size="sm" onClick={() => act(() => api<Message>(`/friends/${r.request_id}/accept`, { method: "POST" }))}>
                Accept
              </Button>
              <Button size="sm" variant="ghost" onClick={() => act(() => api<Message>(`/friends/${r.request_id}`, { method: "DELETE" }))}>
                Decline
              </Button>
            </div>
          ))}

          {data.friends.length === 0 && data.incoming.length === 0 && <p className="py-4 text-center font-mono text-xs text-muted-foreground">{"> no friends yet. share your username."}</p>}
          <ul className="space-y-1">
            {data.friends.map((f) => (
              <li key={f.user.id} className={cn("flex items-center gap-2 rounded-2xl p-2", f.user.id === chatWith ? "bg-foreground/[0.08]" : "hover:bg-foreground/[0.04]")}>
                <button onClick={() => open(f.user.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <Avatar user={f.user} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{displayName(f.user)}</span>
                    <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                      <span className={cn("size-2 shrink-0 rounded-full", f.online ? "bg-string shadow-[0_0_6px_var(--syntax-string)]" : "bg-foreground/20")} />
                      <span className="truncate">{f.online ? (f.activity ?? "online") : "offline"} · Lv {f.user.level} · {f.user.streak}🔥</span>
                    </span>
                  </span>
                  {f.unread > 0 && <span className="rounded-full bg-primary px-2 py-0.5 font-mono text-[10px] text-primary-foreground">{f.unread}</span>}
                </button>
                <Button asChild size="sm" variant="ghost" title="Challenge to a duel">
                  <Link href={`/leagues?tab=duels&with=${f.user.id}`} aria-label={`Duel ${displayName(f.user)}`}>
                    <Swords />
                  </Link>
                </Button>
                <button
                  onClick={() => toast(`Remove ${displayName(f.user)}?`, { action: { label: "Remove", onClick: () => void act(() => api<Message>(`/friends/${f.request_id}`, { method: "DELETE" })) } })}
                  className="rounded-full p-1.5 text-muted-foreground hover:text-destructive"
                  aria-label={`Remove ${displayName(f.user)}`}
                >
                  <UserMinus className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
          {data.outgoing.map((r) => (
            <p key={r.request_id} className="flex items-center justify-between text-xs text-muted-foreground">
              Waiting for @{r.user.username}
              <button className="hover:text-foreground" onClick={() => act(() => api<Message>(`/friends/${r.request_id}`, { method: "DELETE" }))}>
                cancel
              </button>
            </p>
          ))}
        </GlassCard>
        <SharedWithMe />
      </div>
      {active ? (
        <Chat key={active.user.id} friend={active.user} onBack={() => open(null)} />
      ) : (
        <GlassCard className="hidden h-64 place-items-center font-mono text-sm text-muted-foreground lg:grid">{"> pick a friend to chat."}</GlassCard>
      )}
    </div>
  );
}

/* ---------------- leagues ---------------- */
function Board({ id, onLeft }: { id: string; onLeft: () => void }) {
  const { data: l } = useApi<League>(`/leagues/${id}`, { refreshInterval: 60_000, revalidateOnMount: true, keepPreviousData: false });
  if (!l) return <Skeleton className="h-64 rounded-3xl" />;

  async function leave() {
    try {
      await api(`/leagues/${id}`, { method: "DELETE" });
      onLeft();
    } catch (e) {
      fail(e);
    }
  }

  return (
    <GlassCard className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-xl font-semibold tracking-tight">{l.name}</h2>
        <Button
          size="sm"
          variant="glass"
          onClick={() => void navigator.clipboard.writeText(l.invite_code).then(() => toast.success("Invite code copied"), () => toast(`Invite code: ${l.invite_code}`))}
          title="Copy invite code"
        >
          <Copy /> <span className="font-mono">{l.invite_code}</span>
        </Button>
        <Button size="sm" variant="ghost" onClick={() => toast(`Leave ${l.name}?`, { action: { label: "Leave", onClick: () => void leave() } })}>
          <LogOut /> Leave
        </Button>
      </div>
      <p className="mt-1 font-mono text-[11px] text-muted-foreground">
        this week&apos;s XP · resets {new Date(l.week_ends).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}
      </p>
      <ol className="mt-3 space-y-1.5">
        {l.rows.map((r, i) => (
          <motion.li key={r.user.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5", r.me ? "bg-primary/15" : "bg-foreground/[0.04]")}>
            <span className="w-6 text-center font-mono text-sm">{r.rank === 1 && r.week_xp > 0 ? <Crown className="mx-auto size-4 text-number" aria-label="1" /> : r.rank}</span>
            <Avatar user={r.user} size={32} />
            <span className="min-w-0 flex-1 truncate text-sm">
              {displayName(r.user)} <span className="font-mono text-[11px] text-muted-foreground">Lv {r.user.level} · {r.user.streak}🔥</span>
            </span>
            <span className="font-mono text-sm font-semibold">{r.week_xp} XP</span>
          </motion.li>
        ))}
      </ol>
    </GlassCard>
  );
}

export function LeagueTab() {
  const { data: leagues, mutate } = useApi<LeagueSummary[]>("/leagues", { revalidateOnMount: true });
  const [picked, setPicked] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const current = leagues?.find((l) => l.id === picked) ?? leagues?.[0];

  async function enter(path: string, body: unknown) {
    try {
      const l = await api<League>(path, { method: "POST", body });
      await mutate();
      setPicked(l.id);
      setName("");
      setCode("");
    } catch (e) {
      fail(e);
    }
  }

  if (!leagues) return <Skeleton className="h-64 rounded-3xl" />;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <form
          className="glass flex gap-2 rounded-3xl p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void enter("/leagues", { name });
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={64} placeholder="New league name" aria-label="New league name" className={field} />
          <Button type="submit">Create</Button>
        </form>
        <form
          className="glass flex gap-2 rounded-3xl p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void enter("/leagues/join", { code });
          }}
        >
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required minLength={4} maxLength={16} placeholder="Invite code" aria-label="Invite code" className={cn(field, "font-mono")} />
          <Button type="submit" variant="glass">
            Join
          </Button>
        </form>
      </div>
      {leagues.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {leagues.map((l) => (
            <button key={l.id} aria-pressed={l.id === current?.id} onClick={() => setPicked(l.id)} className={cn("rounded-full px-3.5 py-1.5 text-sm", l.id === current?.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {l.name}
            </button>
          ))}
        </div>
      )}
      {current ? (
        <Board
          key={current.id}
          id={current.id}
          onLeft={() => {
            setPicked(null);
            void mutate();
          }}
        />
      ) : (
        <p className="py-10 text-center font-mono text-sm text-muted-foreground">{"> make a league and send friends the invite code."}</p>
      )}
    </div>
  );
}
