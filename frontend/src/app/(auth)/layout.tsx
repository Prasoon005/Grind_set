"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";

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
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <Link href="/" className="mb-8 flex items-center gap-2 font-mono font-semibold">
        <span className="grid size-9 place-items-center rounded-xl bg-primary/15 text-primary">&gt;_</span>
        grindset
      </Link>
      <div className="w-full max-w-[420px]">{children}</div>
    </main>
  );
}
