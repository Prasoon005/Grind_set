"use client";

import { Check, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Props = React.ComponentProps<typeof Input> & { icon: React.ElementType };

export function IconInput({ icon: Icon, className, ...props }: Props) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input className={cn("h-12 pl-10", className)} {...props} />
    </div>
  );
}

/** Password with show/hide and a Caps Lock warning. */
export function PasswordInput({ icon, className, ...props }: Props) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  return (
    <div>
      <div className="relative">
        <IconInput
          icon={icon}
          {...props}
          type={show ? "text" : "password"}
          className={cn("pr-11", className)}
          onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))}
          onBlur={() => setCaps(false)}
        />
        <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-muted-foreground hover:text-foreground" aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}>
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {caps && <p className="mt-1 text-xs text-number">Caps Lock is on.</p>}
    </div>
  );
}

export function PasswordChecks({ value }: { value: string }) {
  const checks = [
    ["8+ characters", value.length >= 8],
    ["A letter", /[A-Za-z]/.test(value)],
    ["A number", /\d/.test(value)],
  ] as const;
  const passed = checks.filter(([, ok]) => ok).length;
  return (
    <div className="space-y-1.5 pt-0.5">
      <div className="grid grid-cols-3 gap-1" aria-hidden>
        {checks.map((_, i) => (
          <span key={i} className={cn("h-1 rounded-full transition-colors duration-300", i < passed ? (passed === 3 ? "bg-string" : "bg-number") : "bg-foreground/10")} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 text-xs">
        {checks.map(([label, ok]) => (
          <li key={label} className={cn("flex items-center gap-1", ok ? "text-string" : "text-muted-foreground")}>
            <Check className={cn("size-3", !ok && "opacity-30")} /> {label}
            <span className="sr-only">{ok ? " done" : " missing"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
