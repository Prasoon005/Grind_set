"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** Base frosted surface. */
export const GlassCard = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { strong?: boolean }>(
  ({ className, strong, ...props }, ref) => (
    <div ref={ref} className={cn(strong ? "glass-strong" : "glass", "rounded-3xl", className)} {...props} />
  ),
);
GlassCard.displayName = "GlassCard";

/**
 * Glass card with a radial light that follows the mouse and a subtle 3D tilt toward the cursor.
 * Both effects are skipped when motion is off (html[data-motion="off"]) or on touch devices.
 */
export function SpotlightCard({
  className,
  children,
  tilt = true,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { tilt?: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const frame = React.useRef<number>(0);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || document.documentElement.dataset.motion === "off") return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      el.style.setProperty("--mx", `${x}px`);
      el.style.setProperty("--my", `${y}px`);
      if (tilt) {
        const rx = ((y / r.height) - 0.5) * -5;
        const ry = ((x / r.width) - 0.5) * 5;
        el.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg)`;
      }
    });
  };

  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    cancelAnimationFrame(frame.current);
    el.style.transform = "";
  };

  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className={cn(
        "group/spot glass relative overflow-hidden rounded-3xl transition-transform duration-500 ease-apple will-change-transform",
        className,
      )}
      {...props}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover/spot:opacity-100"
        style={{
          background:
            "radial-gradient(420px circle at var(--mx, 50%) var(--my, 50%), color-mix(in oklab, var(--primary) 16%, transparent), transparent 60%)",
        }}
      />
      <div className="relative">{children}</div>
    </div>
  );
}
