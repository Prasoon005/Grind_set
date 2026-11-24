import Link from "next/link";
import { TypingHeadline } from "@/components/landing/typing-headline";
import { Button } from "@/components/ui/button";
import { MagneticButton } from "@/components/ui/magnetic-button";

/**
 * Minimal landing for Module 0. The full scroll-story landing (bento grid, demos,
 * platforms marquee) is built in the "Landing page + polish" phase.
 */
export default function Home() {
  return (
    <main className="relative flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <span className="flex items-center gap-2 font-mono font-semibold">
          <span className="grid size-8 place-items-center rounded-lg bg-primary/15 text-primary">&gt;_</span>
          grindset
        </span>
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild variant="glass" size="sm">
            <Link href="/signup">Sign up</Link>
          </Button>
        </nav>
      </header>

      <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-6 pb-24 text-center">
        <p className="glass mb-8 rounded-full px-4 py-1.5 font-mono text-xs text-muted-foreground">
          <span className="text-string">●</span> LeetCode · Codeforces · Code360 · GFG · CSES · InterviewBit
        </p>
        <TypingHeadline />
        <p className="mt-6 max-w-xl text-balance text-lg text-muted-foreground">
          Every DSA problem in one place. Track what you solve, and revise it until it sticks.
          <span className="mt-1 block font-medium text-foreground">Revise smarter. Not harder.</span>
        </p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <MagneticButton asChild size="lg">
            <Link href="/signup">Start practising</Link>
          </MagneticButton>
          <Button asChild variant="ghost" size="lg">
            <Link href="/login">I have an account</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
