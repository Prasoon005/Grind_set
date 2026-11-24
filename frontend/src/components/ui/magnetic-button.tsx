"use client";

import * as React from "react";
import { Button, type ButtonProps } from "./button";

/** Primary CTA that gently pulls toward the cursor. */
export function MagneticButton({ strength = 0.3, ...props }: ButtonProps & { strength?: number }) {
  const wrap = React.useRef<HTMLSpanElement>(null);

  const onMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    const el = wrap.current;
    if (!el || e.pointerType !== "mouse" || document.documentElement.dataset.motion === "off") return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - (r.left + r.width / 2)) * strength;
    const y = (e.clientY - (r.top + r.height / 2)) * strength;
    el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };
  const onLeave = () => {
    if (wrap.current) wrap.current.style.transform = "";
  };

  return (
    <span
      ref={wrap}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className="inline-block p-2 -m-2 transition-transform duration-500 ease-apple"
    >
      <Button {...props} />
    </span>
  );
}
