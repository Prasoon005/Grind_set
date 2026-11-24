import { Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";

// The shell reads the pathname; on routes with params unknown at build time that suspends,
// so it needs a boundary (Cache Components). Known routes still prerender the full shell.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
