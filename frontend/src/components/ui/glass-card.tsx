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
 * A solid panel with a light that follows the pointer: a soft wash inside and a brighter
 * edge where the cursor is, tinted by `glow` (a topic's line colour, say). Touch screens and
 * reduced motion simply skip it. `tilt` is still accepted so older callers keep compiling.
 */
export function SpotlightCard({
  className,
  children,
  tilt: _tilt,
  glow = "var(--primary)",
  onPointerMove,
  style,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { tilt?: boolean; glow?: string }) {
  void _tilt;
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
    onPointerMove?.(e);
  };
  return (
    <div
      onPointerMove={move}
      style={{ ...style, ["--glow" as string]: glow }}
      className={cn(
        "glass group/spot relative overflow-hidden rounded-3xl transition-[border-color,box-shadow,transform] duration-300 ease-apple hover:-translate-y-0.5 hover:border-[color-mix(in_oklab,var(--glow)_45%,transparent)] hover:shadow-[0_18px_40px_-24px_color-mix(in_oklab,var(--glow)_60%,transparent)] motion-reduce:hover:translate-y-0",
        className,
      )}
      {...props}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover/spot:opacity-100 motion-reduce:hidden"
        style={{ background: "radial-gradient(320px circle at var(--mx, 50%) var(--my, 50%), color-mix(in oklab, var(--glow) 14%, transparent), transparent 65%)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] p-px opacity-0 transition-opacity duration-300 group-hover/spot:opacity-100 motion-reduce:hidden"
        style={{
          background: "radial-gradient(180px circle at var(--mx, 50%) var(--my, 50%), color-mix(in oklab, var(--glow) 85%, white 15%), transparent 70%)",
          WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      />
      <div className="relative h-full">{children}</div>
    </div>
  );
}
