"use client";

/** Focus Rooms: solve with friends. Calm music, shared timer, room chat and sealed approaches. */
import { ArrowLeft, Coffee, DoorOpen, Eye, Hand, Lock, Plus, RotateCcw, Send, ShieldCheck, Sparkles, Timer, UserPlus, Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Mixer } from "@/components/layout/music";
import { ProblemPicker, type Picked } from "@/components/practice/shared";
import { RoomWorkspace } from "@/components/rooms/workspace";
import { DifficultyBadge, PlatformLink } from "@/components/problems/badges";
import { Avatar, displayName, fail, field, useFriends } from "@/components/social/people";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ping, timerTone } from "@/lib/feedback";
import { formatDuration } from "@/lib/tracking";
import type { Room, RoomSummary } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const STATUS: Record<string, { label: string; className: string }> = {
  thinking: { label: "Thinking", className: "text-function" },
  coding: { label: "Coding", className: "text-keyword" },
  stuck: { label: "Stuck", className: "text-destructive" },
  solved: { label: "Solved", className: "text-string" },
  break: { label: "On a break", className: "text-muted-foreground" },
};

function FriendChips({ picked, onToggle, exclude = [] }: { picked: string[]; onToggle: (id: string) => void; exclude?: string[] }) {
  const { data } = useFriends();
  const list = (data?.friends ?? []).filter((f) => !exclude.includes(f.user.id));
  if (data && data.friends.length === 0)
    return (
      <p className="text-xs text-muted-foreground">
        No friends yet.{" "}
        <Link href="/leagues?tab=friends" className="text-primary hover:underline">
          Add some
        </Link>{" "}
        to invite them. You can still open a room for yourself.
      </p>
    );
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((f) => (
        <button
          key={f.user.id}
          type="button"
          aria-pressed={picked.includes(f.user.id)}
          onClick={() => onToggle(f.user.id)}
          className={cn("flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition-colors", picked.includes(f.user.id) ? "border-primary bg-primary/15" : "border-[var(--glass-border)]")}
        >
          <Avatar user={f.user} size={24} />
          {displayName(f.user)}
          <span className={cn("size-2 rounded-full", f.online ? "bg-string" : "bg-foreground/20")} aria-label={f.online ? "online" : "offline"} />
        </button>
      ))}
    </div>
  );
}

function Lobby() {
  const router = useRouter();
  const { data: rooms } = useApi<RoomSummary[]>("/rooms", { refreshInterval: 15_000, revalidateOnMount: true });
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<Picked>(null);
  const [invite, setInvite] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const room = await api<Room>("/rooms", { method: "POST", body: { name: name.trim() || "Focus session", problem_id: problem?.id ?? null, invite } });
      router.push(`/rooms?r=${room.id}`);
    } catch (err) {
      fail(err);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 pt-2">
      <section>
        <h1 className="font-display text-3xl font-extrabold sm:text-4xl">
          Focus Rooms. <span className="text-gradient">Solve side by side.</span>
        </h1>
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_1fr]">
        <GlassCard className="relative z-10 p-6">
          <h2 className="mb-3 flex items-center gap-2 font-semibold tracking-tight">
            <Plus className="size-4" /> Open a room
          </h2>
          <form onSubmit={create} className="space-y-3">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Room name, e.g. Graphs before dinner" aria-label="Room name" className={cn(field, "w-full")} />
            <ProblemPicker value={problem} onChange={setProblem} placeholder="Problem to solve (optional)" />
            <div>
              <p className="mb-1.5 text-xs text-muted-foreground">Invite friends</p>
              <FriendChips picked={invite} onToggle={(id) => setInvite((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]))} />
            </div>
            <Button type="submit" className="w-full" loading={busy}>
              {!busy && <DoorOpen />} Open room
            </Button>
          </form>
        </GlassCard>

        <div className="space-y-4">
          <GlassCard className="p-6">
            <h2 className="mb-3 flex items-center gap-2 font-semibold tracking-tight">
              <Users className="size-4" /> Rooms you can join
            </h2>
            {!rooms ? (
              <Skeleton className="h-20 rounded-2xl" />
            ) : rooms.length === 0 ? (
              <p className="py-4 text-center figures text-xs text-muted-foreground">{"No open rooms. Start one."}</p>
            ) : (
              <ul className="space-y-2">
                {rooms.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 rounded-2xl bg-foreground/[0.04] px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{r.name}</p>
                      <p className="truncate text-xs font-medium text-muted-foreground">
                        host {r.host}, {r.members} inside{r.problem ? `, ${r.problem}` : ""}
                      </p>
                    </div>
                    <Button asChild size="sm">
                      <Link href={`/rooms?r=${r.id}`}>{r.joined ? "Return" : "Join"}</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
          <GlassCard className="space-y-2 p-6 text-sm text-muted-foreground">
            <p className="flex gap-2">
              <Lock className="mt-0.5 size-4 shrink-0 text-primary" /> <span><b className="text-foreground">Sealed approaches:</b> everyone writes their idea in private, then all are revealed at once. No copying, no spoilers.</span>
            </p>
            <p className="flex gap-2">
              <Hand className="mt-0.5 size-4 shrink-0 text-number" /> <span><b className="text-foreground">Stuck signal:</b> raise it and the room knows you could use a nudge.</span>
            </p>
            <p className="flex gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-string" /> <span><b className="text-foreground">Private by design:</b> only friends you invite can enter, and room chat is never saved.</span>
            </p>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}

function Countdown({ seconds, label, onDone, riders = [] }: { seconds: number; label: string | null; onDone: () => void; riders?: { id: string; away: boolean }[] }) {
  const [left, setLeft] = useState(seconds);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  useEffect(() => {
    const endsAt = Date.now() + seconds * 1000;
    let rang = false;
    const t = setInterval(() => {
      const now = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
      setLeft(now);
      if (now === 0 && !rang && seconds > 0) {
        rang = true;
        done.current();
      }
    }, 500);
    return () => clearInterval(t);
  }, [seconds]);
  // The timer is a circle line: the lit arc is the time left, the train is "now",
  // and everyone in the room is a station on the loop.
  const total = label === "break" ? 300 : seconds > 1500 ? 3000 : 1500;
  const frac = seconds ? Math.min(1, left / total) : 0;
  const color = label === "break" ? "var(--line-yellow)" : "var(--line-green)";
  const R = 78;
  const C = 2 * Math.PI * R;
  const angle = -Math.PI / 2 + frac * 2 * Math.PI;
  return (
    <div className="relative mx-auto grid size-52 place-items-center" role="timer">
      <svg viewBox="0 0 200 200" className="absolute inset-0 size-full -rotate-0" aria-hidden>
        <circle cx={100} cy={100} r={R} fill="none" stroke="currentColor" strokeOpacity={0.1} strokeWidth={9} />
        <circle
          cx={100}
          cy={100}
          r={R}
          fill="none"
          stroke={color}
          strokeWidth={9}
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - frac)}
          transform="rotate(-90 100 100)"
          style={{ transition: "stroke-dashoffset 0.6s linear, stroke 0.4s" }}
        />
        {riders.map((r, i) => {
          const a = -Math.PI / 2 + ((i + 0.5) / riders.length) * 2 * Math.PI;
          return (
            <circle key={r.id} cx={100 + R * Math.cos(a)} cy={100 + R * Math.sin(a)} r={6} fill="var(--background)" stroke={r.away ? "currentColor" : color} strokeOpacity={r.away ? 0.3 : 1} strokeWidth={3} />
          );
        })}
        {seconds > 0 && left > 0 && (
          <g>
            <circle cx={100 + R * Math.cos(angle)} cy={100 + R * Math.sin(angle)} r={9} fill={color} opacity={0.25} className="motion-safe:animate-ping" style={{ transformOrigin: `${100 + R * Math.cos(angle)}px ${100 + R * Math.sin(angle)}px` }} />
            <circle cx={100 + R * Math.cos(angle)} cy={100 + R * Math.sin(angle)} r={5.5} fill={color} />
          </g>
        )}
      </svg>
      <p className="relative text-center">
        <span className="figures block font-display text-4xl font-extrabold">{formatDuration(seconds ? left : 0, true)}</span>
        <span className="block text-xs text-muted-foreground">{label ? `${label[0].toUpperCase()}${label.slice(1)} time` : "No timer running"}</span>
      </p>
    </div>
  );
}

function Inside({ id }: { id: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const { data: room, error, mutate } = useApi<Room>(`/rooms/${id}`, { refreshInterval: 4000, revalidateOnMount: true, keepPreviousData: false });
  const [text, setText] = useState("");
  const [approach, setApproach] = useState("");
  const [inviting, setInviting] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const count = room?.messages.length ?? 0;
  const seen = useRef(0);
  const settings = user?.settings;

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
    const last = room?.messages.at(-1);
    if (seen.current && count > seen.current && last && last.user_id !== user?.id) ping(settings);
    seen.current = count;
  }, [count]); // eslint-disable-line react-hooks/exhaustive-deps -- only when messages arrive

  if (error)
    return (
      <GlassCard className="mx-auto mt-8 max-w-lg p-8 text-center">
        <p className="figures text-sm text-muted-foreground">{error.detail ?? "Room not found."}</p>
        <Button asChild variant="glass" className="mt-4">
          <Link href="/rooms">All rooms</Link>
        </Button>
      </GlassCard>
    );
  if (!room) return <Skeleton className="mt-2 h-[70vh] rounded-3xl" />;

  async function act(path: string, method: string, body?: unknown) {
    try {
      await mutate(await api<Room>(`/rooms/${id}${path}`, { method, body }), { revalidate: false });
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }

  async function leave() {
    try {
      await api(`/rooms/${id}/leave`, { method: "POST" });
      router.push("/rooms");
    } catch (e) {
      fail(e);
    }
  }

  if (!room.joined)
    return (
      <GlassCard className="mx-auto mt-8 max-w-lg space-y-4 p-8 text-center">
        <Users className="mx-auto size-10 text-primary" />
        <h1 className="font-display text-2xl font-extrabold">{room.name}</h1>
        <p className="text-sm text-muted-foreground">
          {room.members.length} inside{room.problem ? `, solving ${room.problem.title}` : ""}
        </p>
        <Button size="lg" onClick={() => act("/join", "POST")}>
          <DoorOpen /> Join room
        </Button>
      </GlassCard>
    );

  const me = room.members.find((m) => m.user_id === user?.id);
  const sealedCount = room.members.filter((m) => m.sealed).length;

  return (
    <div className="space-y-4 pt-2">
      <header className="flex flex-wrap items-center gap-2">
        <Link href="/rooms" className="rounded-full p-2 text-muted-foreground hover:bg-foreground/[0.06]" aria-label="All rooms">
          <ArrowLeft className="size-4" />
        </Link>
        <h1 className="mr-auto truncate font-display text-2xl font-extrabold">{room.name}</h1>
        {room.owner && (
          <Button size="sm" variant="glass" onClick={() => setInviting((v) => !v)} aria-expanded={inviting}>
            <UserPlus /> Invite
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => toast(room.owner ? "Close the room for everyone?" : "Leave this room?", { action: { label: room.owner ? "Close" : "Leave", onClick: () => void leave() } })}>
          <DoorOpen /> {room.owner ? "Close room" : "Leave"}
        </Button>
      </header>

      {inviting && (
        <GlassCard className="p-4">
          <FriendChips picked={[]} exclude={room.invited} onToggle={(friend) =>
              void api(`/rooms/${id}/invite`, { method: "POST", body: { friend_id: friend } }).then(() => {
                toast.success("Invited");
                void mutate();
              }, fail)
            } />
        </GlassCard>
      )}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[260px_1fr] 2xl:grid-cols-[280px_1fr_320px]">
        <div className="space-y-4">
          <GlassCard className="p-4">
            <p className="mb-2 text-sm font-semibold">In the room</p>
            <ul className="space-y-2">
              <AnimatePresence initial={false}>
                {room.members.map((m) => (
                  <motion.li key={m.user_id} layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: m.away ? 0.5 : 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2">
                    <span className="relative">
                      <Avatar user={{ id: m.user_id, username: m.username, display_name: m.name, level: 1, xp: 0, streak: 0 }} size={30} />
                      <span className={cn("absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-background", m.away ? "bg-foreground/30" : "bg-string")} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {m.user_id === user?.id ? "You" : m.name}
                      {m.owner && <span className="ml-1 text-xs font-medium text-muted-foreground">host</span>}
                    </span>
                    <span className={cn("figures text-xs", STATUS[m.status]?.className)}>{m.away ? "away" : m.sharing ? "sharing code" : STATUS[m.status]?.label}</span>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
            <p className="mb-1.5 mt-4 text-xs text-muted-foreground">Your status</p>
            <div className="flex flex-wrap gap-1">
              {Object.entries(STATUS).map(([key, s]) => (
                <button key={key} aria-pressed={me?.status === key} onClick={() => act("/status", "PUT", { status: key })} className={cn("rounded-full border px-2.5 py-1 text-xs", me?.status === key ? "border-primary bg-primary/15" : "border-[var(--glass-border)] text-muted-foreground hover:text-foreground")}>
                  {key === "stuck" && <Hand className="mr-1 inline size-3" />}
                  {s.label}
                </button>
              ))}
            </div>
          </GlassCard>

          <GlassCard className="space-y-3 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Timer className="size-4" /> Shared timer
            </p>
            <Countdown
              key={`${room.timer_label}-${room.seconds_left > 0}`}
              seconds={room.seconds_left}
              label={room.timer_label}
              riders={room.members.map((m) => ({ id: m.user_id, away: m.away }))}
              onDone={() => {
                timerTone(settings);
                toast(room.timer_label === "break" ? "Break over. Back to it!" : "Time! Take a short break.");
              }}
            />
            <div className="grid grid-cols-3 gap-1.5">
              <Button size="sm" variant="glass" onClick={() => act("/timer", "PUT", { minutes: 25, label: "focus" })}>
                25 min
              </Button>
              <Button size="sm" variant="glass" onClick={() => act("/timer", "PUT", { minutes: 50, label: "focus" })}>
                50 min
              </Button>
              <Button size="sm" variant="glass" onClick={() => act("/timer", "PUT", { minutes: 5, label: "break" })} aria-label="5 minute break">
                <Coffee /> 5
              </Button>
            </div>
            {room.seconds_left > 0 && (
              <Button size="sm" variant="ghost" className="w-full" onClick={() => act("/timer", "PUT", { minutes: 0 })}>
                Stop timer
              </Button>
            )}
          </GlassCard>

          <GlassCard className="p-4">
            <p className="mb-3 text-sm font-semibold">Your music</p>
            <Mixer compact />
          </GlassCard>
        </div>

        <div className="min-w-0 space-y-4">
          <RoomWorkspace key={room.problem?.id ?? "scratch"} room={room} onRoom={(r) => void mutate(r, { revalidate: false })} />

          <GlassCard className="relative z-10 space-y-3 p-5">
            {room.problem ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="mr-auto text-xl font-semibold tracking-tight">{room.problem.title}</h2>
                  <DifficultyBadge difficulty={room.problem.difficulty} />
                </div>
                <div className="flex flex-wrap gap-2">
                  {room.problem.links.map((l) => (
                    <PlatformLink key={l.url} platform={l.platform} url={l.url} />
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">No problem picked yet. {room.owner ? "Choose one below." : "The host can choose one."}</p>
            )}
            {room.owner && <ProblemPicker value={null} placeholder={room.problem ? "Switch to another problem..." : "Pick a problem..."} onChange={(p) => p && void act("/problem", "PUT", { problem_id: p.id })} />}
          </GlassCard>

          <GlassCard className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto flex items-center gap-2 font-semibold tracking-tight">
                {room.revealed ? <Eye className="size-4 text-string" /> : <Lock className="size-4 text-primary" />} Sealed approaches, round {room.round}
              </h2>
              <span className="text-xs font-medium text-muted-foreground">{sealedCount}/{room.members.length} sealed</span>
            </div>
            {!room.revealed ? (
              <>
                <p className="text-xs text-muted-foreground">Write your idea. Nobody sees it until everyone here has sealed theirs.</p>
                <textarea value={approach} onChange={(e) => setApproach(e.target.value)} rows={3} maxLength={2000} aria-label="Your approach" placeholder={me?.sealed ? "Sealed. Type again to change it." : "I would..."} className="w-full resize-y rounded-2xl border border-input bg-[var(--glass-fill)] px-4 py-3 text-sm outline-none focus-visible:border-primary/60" />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={!approach.trim()} onClick={() => act("/approach", "POST", { body: approach }).then((ok) => ok && setApproach(""))}>
                    <Lock /> {me?.sealed ? "Re-seal" : "Seal my approach"}
                  </Button>
                  {room.owner && sealedCount > 0 && (
                    <Button size="sm" variant="ghost" onClick={() => act("/reveal", "POST", {})}>
                      <Eye /> Reveal now
                    </Button>
                  )}
                  {me?.sealed && <span className="self-center figures text-xs text-string">✓ yours is sealed</span>}
                </div>
              </>
            ) : (
              <>
                <ul className="space-y-2">
                  {room.members.filter((m) => m.approach).map((m, i) => (
                    <motion.li key={m.user_id} initial={{ opacity: 0, rotateX: 70 }} animate={{ opacity: 1, rotateX: 0 }} transition={{ delay: i * 0.15 }} className="rounded-2xl bg-foreground/[0.05] p-3">
                      <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-primary">
                        <Sparkles className="size-3" /> {m.name}
                      </p>
                      <p className="whitespace-pre-wrap text-sm">{m.approach}</p>
                    </motion.li>
                  ))}
                </ul>
                {room.owner && (
                  <Button size="sm" variant="glass" onClick={() => act("/reveal", "POST", { new_round: true })}>
                    <RotateCcw /> New round
                  </Button>
                )}
              </>
            )}
          </GlassCard>
        </div>

        <GlassCard className="flex h-[70dvh] min-h-96 flex-col overflow-hidden lg:col-span-2 2xl:col-span-1">
          <p className="border-b px-4 py-3 text-sm font-semibold">Discussion <span className="figures text-xs font-normal text-muted-foreground">not saved</span></p>
          <div ref={box} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite">
            {room.messages.map((m) =>
              m.user_id === null ? (
                <p key={m.id} className="text-center text-xs font-medium text-muted-foreground">{m.body}</p>
              ) : (
                <div key={m.id} className={cn("w-fit max-w-[90%] rounded-2xl px-3 py-2 text-sm", m.user_id === user?.id ? "ml-auto bg-primary/20" : "bg-foreground/[0.07]")}>
                  {m.user_id !== user?.id && <p className="text-[10px] font-semibold text-primary">{m.name}</p>}
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                </div>
              ),
            )}
          </div>
          <form
            className="flex gap-2 border-t p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) void act("/messages", "POST", { body: text }).then((ok) => ok && setText(""));
            }}
          >
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Discuss..." aria-label="Message the room" className={field} />
            <Button type="submit" size="icon" disabled={!text.trim()} aria-label="Send">
              <Send />
            </Button>
          </form>
        </GlassCard>
      </div>
    </div>
  );
}

function RoomsView() {
  const { user } = useAuth();
  const id = useSearchParams().get("r");
  if (!user) return null;
  return id ? <Inside key={id} id={id} /> : <Lobby />;
}

export default function RoomsPage() {
  return (
    <Suspense>
      <RoomsView />
    </Suspense>
  );
}
