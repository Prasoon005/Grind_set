import { MeshGround } from "@/components/layout/mesh-ground";
import { MetroBackdrop } from "@/components/layout/metro-backdrop";

/**
 * The page ground: night-map ink (or diagram white) with a faint station grid and a living
 * metro network behind everything. Kept under its old name so every layout keeps working.
 */
export function AuroraBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 bg-background">
      <MeshGround />
      <div
        className="absolute inset-0 opacity-[0.45] dark:opacity-[0.3]"
        style={{
          backgroundImage: "radial-gradient(color-mix(in oklab, var(--foreground) 13%, transparent) 1px, transparent 1.2px)",
          backgroundSize: "28px 28px",
        }}
      />
      <MetroBackdrop />
      {/* keeps the reading column calm: the network fades toward the middle of the screen */}
      <div
        className="absolute inset-0"
        style={{ background: "radial-gradient(ellipse 55% 60% at 50% 45%, color-mix(in oklab, var(--background) 72%, transparent), transparent 75%)" }}
      />
    </div>
  );
}
