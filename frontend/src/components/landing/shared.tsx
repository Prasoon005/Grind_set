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

/** A title whose words rise into place one after another. */
function RisingTitle({ text }: { text: string }) {
  const words = text.split(" ");
  return (
    <motion.span initial="hidden" whileInView="show" viewport={{ once: true, margin: "-80px" }} transition={{ staggerChildren: 0.06 }} aria-label={text}>
      {words.map((w, i) => (
        <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.08em] align-bottom">
          <motion.span
            className="inline-block"
            variants={{ hidden: { y: "105%" }, show: { y: "0%", transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] } } }}
          >
            {w}
            {i < words.length - 1 ? " " : ""}
          </motion.span>
        </span>
      ))}
    </motion.span>
  );
}

/** A short line segment that draws itself and arrives at a station. */
function LineMark({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 120 16" className="mx-auto mb-6 h-4 w-28" aria-hidden>
      <motion.path
        d="M4 8 H96"
        stroke={color}
        strokeWidth={5}
        strokeLinecap="round"
        fill="none"
        initial={{ pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.circle
        cx={106}
        cy={8}
        r={5.5}
        fill="var(--background)"
        stroke={color}
        strokeWidth={3.5}
        initial={{ scale: 0 }}
        whileInView={{ scale: 1 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ delay: 0.75, type: "spring", stiffness: 400, damping: 18 }}
        style={{ transformOrigin: "106px 8px" }}
      />
    </svg>
  );
}

export function Section({
  id,
  title,
  lead,
  children,
  className,
  line = "var(--line-blue)",
}: {
  id?: string;
  title: React.ReactNode;
  lead?: string;
  children: React.ReactNode;
  className?: string;
  line?: string;
}) {
  return (
    <section id={id} data-stop={id} className={cn("mx-auto w-full max-w-6xl scroll-mt-24 px-6 py-24 sm:py-32", className)}>
      <div className="mx-auto mb-12 max-w-2xl text-center">
        <LineMark color={line} />
        <h2 className="font-display text-balance text-4xl font-extrabold sm:text-6xl">{typeof title === "string" ? <RisingTitle text={title} /> : title}</h2>
        {lead && (
          <Reveal delay={0.2}>
            <p className="mt-4 text-balance text-lg text-muted-foreground">{lead}</p>
          </Reveal>
        )}
      </div>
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
        <span className="ml-3 truncate text-xs font-medium text-muted-foreground">{title}</span>
      </div>
      {children}
    </div>
  );
}
