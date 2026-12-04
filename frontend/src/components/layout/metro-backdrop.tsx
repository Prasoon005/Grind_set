"use client";

/**
 * The living backdrop: a faint metro network with trains running along its lines.
 * Canvas, ~30 fps, pauses when the tab is hidden, static with motion off.
 * Intensity follows <html data-backdrop>: "hero" on the landing page, quieter in the app.
 * It drifts slowly with scroll (parallax) and stations near the pointer light up.
 */
import { useEffect, useRef } from "react";
import { useMotionEnabled } from "@/lib/hooks";

const LINE_VARS = ["--line-blue", "--line-red", "--line-yellow", "--line-green", "--line-violet", "--line-magenta", "--line-pink"];
const G = 56; // grid unit
const DIRS: [number, number][] = [
  [1, 0],
  [1, -1],
  [1, 1],
  [0, 1],
  [0, -1],
];

type Pt = { x: number; y: number };
type Line = { color: string; pts: Pt[]; lens: number[]; total: number; stations: Pt[]; trains: { at: number; speed: number }[] };

/** Small seeded PRNG so the map is stable between renders. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildNetwork(w: number, h: number, colors: string[], count: number): Line[] {
  const rand = rng(20261204);
  const lines: Line[] = [];
  for (let i = 0; i < count; i++) {
    const pts: Pt[] = [];
    let x = -G * 2;
    let y = Math.round(((i + 0.5) / count) * h / G + (rand() - 0.5) * 3) * G;
    let dir: [number, number] = [1, 0];
    pts.push({ x, y });
    while (x < w + G * 2) {
      // turn at most 45 degrees, prefer running right, stay inside the tile
      const options = DIRS.filter(([dx, dy]) => (dx === 1 || dir[0] === 1) && Math.abs(dx - dir[0]) + Math.abs(dy - dir[1]) <= 1);
      let next = rand() < 0.45 ? dir : options[Math.floor(rand() * options.length)];
      if (y < G * 2 && next[1] < 0) next = [1, 0];
      if (y > h - G * 2 && next[1] > 0) next = [1, 0];
      if (next[0] === 0 && dir[0] === 0) next = [1, next[1]];
      dir = next;
      const steps = dir[0] === 0 ? 1 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * 5);
      x += dir[0] * steps * G;
      y += dir[1] * steps * G;
      pts.push({ x, y });
    }
    const lens: number[] = [];
    let total = 0;
    for (let k = 1; k < pts.length; k++) {
      const l = Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
      lens.push(l);
      total += l;
    }
    const stations = pts.slice(1, -1).filter(() => rand() < 0.7);
    const trains = Array.from({ length: 1 + Math.floor(rand() * 2) }, () => ({ at: rand() * total, speed: 38 + rand() * 46 }));
    lines.push({ color: colors[i % colors.length], pts, lens, total, stations, trains });
  }
  return lines;
}

function pointAt(line: Line, d: number): Pt {
  let rest = ((d % line.total) + line.total) % line.total;
  for (let k = 0; k < line.lens.length; k++) {
    if (rest <= line.lens[k]) {
      const t = rest / line.lens[k];
      const a = line.pts[k];
      const b = line.pts[k + 1];
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    rest -= line.lens[k];
  }
  return line.pts[line.pts.length - 1];
}

export function MetroBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  const motionOn = useMotionEnabled();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const root = document.documentElement;

    let w = 0;
    let h = 0;
    let tileH = 0;
    let lines: Line[] = [];
    let bg = "#12151b";
    let dark = true;
    let hero = false;
    const pointer = { x: -9999, y: -9999 };

    const read = () => {
      const cs = getComputedStyle(root);
      dark = root.classList.contains("dark");
      hero = root.dataset.backdrop === "hero";
      bg = cs.getPropertyValue("--background").trim() || bg;
      const colors = LINE_VARS.map((v) => cs.getPropertyValue(v).trim() || "#3d9be9");
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      tileH = Math.max(h * 1.4, 900);
      lines = buildNetwork(w, tileH, colors, Math.max(4, Math.min(8, Math.round(w / 240))));
    };

    const draw = (dt: number) => {
      const lineAlpha = (hero ? 0.2 : 0.11) * (dark ? 1 : 0.85);
      const offset = -((window.scrollY * 0.12) % tileH);
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const tile of [0, tileH]) {
        const oy = offset + tile;
        if (oy > h || oy + tileH < 0) continue;
        for (const line of lines) {
          // track
          ctx.globalAlpha = lineAlpha;
          ctx.strokeStyle = line.color;
          ctx.lineWidth = 5;
          ctx.beginPath();
          line.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y + oy) : ctx.moveTo(p.x, p.y + oy)));
          ctx.stroke();
          // stations, brighter near the pointer
          for (const s of line.stations) {
            const sy = s.y + oy;
            if (sy < -10 || sy > h + 10) continue;
            const near = Math.max(0, 1 - Math.hypot(s.x - pointer.x, sy - pointer.y) / 180);
            ctx.globalAlpha = Math.min(1, lineAlpha * 1.6 + near * 0.6);
            ctx.fillStyle = bg;
            ctx.strokeStyle = line.color;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(s.x, sy, 5 + near * 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          // trains: a bright head with a fading tail
          for (const t of line.trains) {
            if (dt) t.at += t.speed * dt;
            const head = pointAt(line, t.at);
            const tail = pointAt(line, t.at - 90);
            const hy = head.y + oy;
            if (hy < -100 || hy > h + 100) continue;
            const grad = ctx.createLinearGradient(tail.x, tail.y + oy, head.x, hy);
            grad.addColorStop(0, "transparent");
            grad.addColorStop(1, line.color);
            ctx.globalAlpha = hero ? 0.85 : 0.5;
            ctx.strokeStyle = grad;
            ctx.lineWidth = 5;
            ctx.beginPath();
            // follow the track between tail and head
            const steps = 8;
            for (let k = 0; k <= steps; k++) {
              const p = pointAt(line, t.at - 90 + (90 * k) / steps);
              if (k) ctx.lineTo(p.x, p.y + oy);
              else ctx.moveTo(p.x, p.y + oy);
            }
            ctx.stroke();
            ctx.globalAlpha = hero ? 0.9 : 0.55;
            ctx.fillStyle = line.color;
            ctx.beginPath();
            ctx.arc(head.x, hy, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    read();
    draw(0);

    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 33) return; // ~30 fps is plenty for a backdrop
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      draw(dt);
    };
    const start = () => {
      if (!motionOn || raf) return;
      last = 0;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    start();

    let resizeT: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      clearTimeout(resizeT);
      resizeT = setTimeout(() => {
        read();
        draw(0);
      }, 150);
    };
    const onScroll = () => {
      if (!raf) draw(0);
    };
    const onPointer = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    const observer = new MutationObserver(() => {
      read();
      draw(0);
    });
    observer.observe(root, { attributes: true, attributeFilter: ["class", "data-backdrop", "data-accent"] });

    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      clearTimeout(resizeT);
      observer.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [motionOn]);

  return <canvas ref={ref} aria-hidden className="absolute inset-0" />;
}
