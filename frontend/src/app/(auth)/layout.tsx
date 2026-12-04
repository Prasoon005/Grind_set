"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { WelcomePanel } from "@/components/auth/welcome-panel";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { useAuth } from "@/lib/auth";

function Panel() {
  return <WelcomePanel path={usePathname()} />;
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    // Signed in (already, or just now): go to ?next (internal paths only) or the dashboard.
    if (status !== "authenticated") return;
    const next = new URLSearchParams(window.location.search).get("next");
    router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
  }, [status, router]);

  return (
    <main className="grid min-h-dvh grid-cols-1 lg:grid-cols-[1.1fr_1fr]">
      <Suspense fallback={<div className="hidden lg:block" />}>
        <Panel />
      </Suspense>
      <section className="flex min-w-0 flex-col px-4 py-6 sm:px-8">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg bg-foreground font-mono text-[13px] font-semibold text-background">&gt;_</span>
            <span className="font-display text-lg font-extrabold">grindset</span>
          </Link>
          <ThemeToggle />
        </header>
        <div className="flex flex-1 flex-col items-center justify-center py-8">
          <div className="w-full max-w-[440px]">{children}</div>
        </div>
        <p className="text-center text-sm text-muted-foreground">
          <Link href="/" className="inline-flex items-center gap-1.5 hover:text-foreground">
            <ArrowLeft className="size-4" /> Back to home
          </Link>
        </p>
      </section>
    </main>
  );
}
