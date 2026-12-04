"use client";

/**
 * The one hero action per screen: a solid button with a living liquid-metal rim (Paper Shaders).
 * The metal idles slowly and quickens on hover; with motion off it is a still chrome edge.
 * Use it sparingly: one per view, for the action that matters most.
 */
import { LiquidMetal } from "@paper-design/shaders-react";
import { Slot } from "@radix-ui/react-slot";
import { useState } from "react";
import { useMotionEnabled } from "@/lib/hooks";
import { cn } from "@/lib/utils";

export function LiquidMetalButton({
  asChild,
  className,
  children,
  size = "md",
  tint = "#cfe6ff",
  ...props
}: React.ComponentProps<"button"> & { asChild?: boolean; size?: "md" | "lg"; tint?: string }) {
  const motionOn = useMotionEnabled();
  const [hot, setHot] = useState(false);
  const Comp = asChild ? Slot : "button";
  return (
    <span
      className={cn("group relative inline-flex rounded-xl p-[3px] shadow-[0_10px_30px_-12px_rgba(140,190,255,0.45)] transition-transform duration-200 ease-out active:scale-[0.97]", className)}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
    >
      <LiquidMetal
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl"
        style={{ width: "100%", height: "100%" }}
        colorBack="#5d6573"
        colorTint={tint}
        repetition={3}
        softness={0.35}
        shiftRed={0.25}
        shiftBlue={0.35}
        distortion={0.12}
        contour={0.5}
        angle={70}
        shape="none"
        scale={1}
        speed={motionOn ? (hot ? 1.1 : 0.35) : 0}
      />
      <Comp
        className={cn(
          "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[9px] bg-[#0f1217] font-semibold text-white outline-none",
          "shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-colors group-hover:bg-[#151a22] focus-visible:ring-2 focus-visible:ring-line-blue",
          "[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:transition-transform group-hover:[&_svg:last-child]:translate-x-0.5",
          size === "lg" ? "h-12 px-6 text-base" : "h-10 px-5 text-sm",
        )}
        {...props}
      >
        {children}
      </Comp>
    </span>
  );
}
