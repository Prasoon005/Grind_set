/** Slow-moving aurora gradient (navy, purple, teal). Glass needs colour behind it. */
export function AuroraBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-background">
      <div
        className="absolute -left-[20%] -top-[30%] h-[80vh] w-[80vw] animate-aurora rounded-full opacity-70 blur-[110px]"
        style={{ background: "radial-gradient(closest-side, var(--aurora-1), transparent)" }}
      />
      <div
        className="absolute -right-[15%] top-[10%] h-[70vh] w-[60vw] animate-aurora rounded-full opacity-60 blur-[120px] [animation-delay:-9s]"
        style={{ background: "radial-gradient(closest-side, var(--aurora-2), transparent)" }}
      />
      <div
        className="absolute -bottom-[30%] left-[20%] h-[70vh] w-[70vw] animate-aurora rounded-full opacity-50 blur-[120px] [animation-delay:-18s]"
        style={{ background: "radial-gradient(closest-side, var(--aurora-3), transparent)" }}
      />
      {/* faint code grid */}
      <div
        className="absolute inset-0 opacity-[0.035] dark:opacity-[0.05]"
        style={{
          backgroundImage:
            "linear-gradient(var(--foreground) 1px, transparent 1px), linear-gradient(90deg, var(--foreground) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
        }}
      />
    </div>
  );
}
