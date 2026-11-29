"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/** Fades and rises into place when scrolled into view (a plain fade with motion off). */
export function Reveal({ children, className, delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

export function Section({ id, eyebrow, title, lead, children, className }: { id?: string; eyebrow: string; title: React.ReactNode; lead?: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={cn("mx-auto w-full max-w-6xl scroll-mt-24 px-6 py-24 sm:py-32", className)}>
      <Reveal className="mx-auto mb-12 max-w-2xl text-center">
        <p className="font-mono text-xs text-comment">{`// ${eyebrow}`}</p>
        <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-5xl">{title}</h2>
        {lead && <p className="mt-4 text-balance text-lg text-muted-foreground">{lead}</p>}
      </Reveal>
      {children}
    </section>
  );
}

/** A window frame with the three dots. */
export function Window({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("glass-strong overflow-hidden rounded-3xl text-left", className)}>
      <div className="flex items-center gap-1.5 border-b px-4 py-3">
        <span className="size-3 rounded-full bg-[#ff5f57]" />
        <span className="size-3 rounded-full bg-[#febc2e]" />
        <span className="size-3 rounded-full bg-[#28c840]" />
        <span className="ml-3 truncate font-mono text-[11px] text-muted-foreground">{title}</span>
      </div>
      {children}
    </div>
  );
}
