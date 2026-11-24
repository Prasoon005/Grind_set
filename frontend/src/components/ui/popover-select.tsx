"use client";

import { Check, ChevronDown, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type Option = { value: string; label: string; hint?: string };

/** Glass dropdown with optional search. Single select; `null` = none. */
export function PopoverSelect({
  value,
  onChange,
  options,
  placeholder,
  icon,
  searchable = false,
  clearable = true,
  align = "left",
  className,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  options: Option[];
  placeholder: string;
  icon?: React.ReactNode;
  searchable?: boolean;
  clearable?: boolean;
  align?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? options.filter((o) => o.label.toLowerCase().includes(s)) : options;
  }, [options, q]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const pick = (v: string | null) => {
    onChange(v);
    setOpen(false);
    setQ("");
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open && filtered[active]) {
      e.preventDefault();
      pick(filtered[active].value);
    }
  };

  return (
    <div ref={ref} className={cn("relative", className)} onKeyDown={onKey}>
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setActive(0);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex h-9 w-full items-center gap-2 rounded-full border px-3.5 text-sm transition-all duration-200",
          selected
            ? "border-primary/40 bg-primary/10 text-foreground"
            : "border-[var(--glass-border)] bg-[var(--glass-fill)] text-muted-foreground hover:text-foreground",
        )}
      >
        {icon}
        <span className="truncate">{selected?.label ?? placeholder}</span>
        {selected && clearable ? (
          <X
            className="ml-auto size-3.5 shrink-0 opacity-60 hover:opacity-100"
            onClick={(e) => {
              e.stopPropagation();
              pick(null);
            }}
            aria-label="Clear"
          />
        ) : (
          <ChevronDown className={cn("ml-auto size-3.5 shrink-0 transition-transform", open && "rotate-180")} />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className={cn(
              "glass-strong absolute top-11 z-40 w-64 overflow-hidden rounded-2xl p-1.5",
              align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left",
            )}
            role="listbox"
          >
            {searchable && (
              <div className="mb-1 flex items-center gap-2 border-b px-2.5 pb-1.5">
                <Search className="size-3.5 text-muted-foreground" />
                <input
                  autoFocus
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setActive(0);
                  }}
                  placeholder="search..."
                  className="h-8 w-full bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground/60"
                />
              </div>
            )}
            <ul className="max-h-72 overflow-y-auto">
              {filtered.length === 0 && <li className="px-3 py-4 text-center font-mono text-xs text-muted-foreground">no match</li>}
              {filtered.map((o, i) => (
                <li key={o.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={o.value === value}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(o.value)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors",
                      i === active && "bg-foreground/[0.07]",
                    )}
                  >
                    <Check className={cn("size-3.5 shrink-0 text-primary", o.value === value ? "opacity-100" : "opacity-0")} />
                    <span className="flex-1 truncate">{o.label}</span>
                    {o.hint && <span className="font-mono text-[11px] text-muted-foreground">{o.hint}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
