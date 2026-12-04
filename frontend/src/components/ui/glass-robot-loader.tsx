"use client"

import { useEffect, useId, useRef } from "react"
import type { CSSProperties } from "react"

/**
 * GlassRobotLoader (from 21st.dev): a glass tile robot face used as a loading indicator.
 *
 * Indeterminate (no `progress`): the glass tile pops out of nothing, the robot face forms
 * (bubble -> tile -> droplets -> bars -> brackets), idles (bobbing, looking around, blinking
 * while a light arc circles the rim), then melts back and loops.
 * Determinate (`progress` 0-100): forms once and stays, the rim arc fills to the value.
 */

const outCubic = (k: number) => 1 - Math.pow(1 - k, 3)
const smooth = (k: number) => k * k * (3 - 2 * k)

const FORMATION_SECONDS = 1.25

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const inOutCubic = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
const outBack = (k: number) => {
  const c = 1.70158
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2)
}

type Frame = {
  w: number
  h: number
  r: number
  sx: number
  sy: number
  eyes: number
  drops: number
  bars: number
  bend: number
  chroma: number
  done: boolean
}

/** The tile at `t` seconds into its formation: a bubble grows, squares off into the
 * tile, four droplets bead at the corners, run together into bars and curl into brackets. */
function formation(t: number, W: number, H: number, R: number): Frame {
  const m = Math.min(W, H)
  const grow = outBack(seg(t, 0, 0.3))
  const d = lerp(0.32, 1, grow) * m
  const morph = inOutCubic(seg(t, 0.24, 0.48))
  const w = lerp(d, W, morph)
  const h = lerp(d, H, morph)
  const r = Math.min(lerp(d / 2, R, morph), w / 2, h / 2)
  // a jelly wobble once the bubble has squared off
  const since = t - 0.46
  const wob = since > 0 ? Math.sin(since * 19) * Math.exp(-since * 5) * 0.045 : 0
  const chroma = seg(t, 0, 0.08) * (1 - inOutCubic(seg(t, 0.68, FORMATION_SECONDS)))
  return {
    w,
    h,
    r,
    sx: 1 + wob,
    sy: 1 - wob,
    eyes: outBack(seg(t, 0, 0.16)),
    drops: outBack(seg(t, 0.3, 0.44)),
    bars: inOutCubic(seg(t, 0.4, 0.58)),
    bend: inOutCubic(seg(t, 0.62, 0.86)),
    chroma,
    done: t >= FORMATION_SECONDS,
  }
}

/** A rounded rectangle centred on 0,0 as path data. */
function roundRect(w: number, h: number, r: number) {
  const x = -w / 2
  const y = -h / 2
  r = Math.max(0, Math.min(r, w / 2, h / 2))
  return (
    "M" + (x + r) + " " + y + "H" + (x + w - r) + "A" + r + " " + r + " 0 0 1 " + (x + w) + " " + (y + r) +
    "V" + (y + h - r) + "A" + r + " " + r + " 0 0 1 " + (x + w - r) + " " + (y + h) +
    "H" + (x + r) + "A" + r + " " + r + " 0 0 1 " + x + " " + (y + h - r) +
    "V" + (y + r) + "A" + r + " " + r + " 0 0 1 " + (x + r) + " " + y + "Z"
  )
}

/** One side of the logo in logo units (logo is 100 units tall). side = -1 left, 1 right. */
function sidePiece(f: Frame, side: number) {
  const bx = 98 * side
  // droplets bead near the tile's corners, then slide into the bracket's ends
  const dx = lerp(86, 98, f.bars) * side
  const dy = lerp(56, 50, f.bars)
  const dropR = f.drops * lerp(lerp(17, 27, f.bars), 11, f.bend)
  const e = 15 * f.bend * -side // the ends curl in toward the face
  const k = 30 * f.bend * side // the middle bows out
  let path = ""
  if (f.bend > 0.001) {
    path = "M" + (bx + e) + " -50Q" + (bx + k) + " 0 " + (bx + e) + " 50"
  } else if (f.bars > 0.02) {
    const reach = lerp(-50, 0, f.bars)
    path = "M" + bx + " -50L" + bx + " " + reach + "M" + bx + " 50L" + bx + " " + -reach
  }
  return { path, top: [dx + e * f.bend, -dy], bottom: [dx + e * f.bend, dy], dropR, stroke: lerp(30, 22, f.bend) }
}

const HOLD = 2.4 // seconds the formed robot idles before melting
const COLLAPSE = 1.1 // seconds to melt back into a bubble
const REST = 0.35 // empty beat between loops
const PERIOD = FORMATION_SECONDS + HOLD + COLLAPSE + REST
/** One eye as a three-point stroke: half-width, end-point y, apex y, stroke width (logo units). */
type Eye = { hw: number; end: number; apex: number; sw: number }
const HAPPY: Eye = { hw: 20, end: 10, apex: -12, sw: 17 }
const FLAT: Eye = { hw: 19, end: 0, apex: 0, sw: 14 }
const CALM: Eye = { hw: 18, end: -4, apex: 9, sw: 16 }
const WIDE: Eye = { hw: 1, end: 0, apex: 0, sw: 24 }
/** Expressions the face cycles through while idling: [left eye, right eye]. */
const EXPRESSIONS: Eye[][] = [
  [HAPPY, { ...FLAT, sw: 16 }], // wink
  [WIDE, WIDE], // surprised
  [FLAT, FLAT], // focused
  [CALM, CALM], // calm
  [HAPPY, HAPPY],
]
const EXPRESSION_SECONDS = 1.1
const BLINK_EVERY = 2.9
const BLINK_LEN = 0.16

/** Where the loop is at `T` seconds: formation time, overall scale, and how "alive" the face is. */
function timeline(T: number, loop: boolean) {
  if (!loop) {
    const t = Math.min(T, FORMATION_SECONDS)
    return { t, scale: outCubic(seg(T, 0, 0.24)), alive: smooth(seg(T, FORMATION_SECONDS - 0.3, FORMATION_SECONDS + 0.3)), melting: false }
  }
  const c = T % PERIOD
  const hold0 = FORMATION_SECONDS
  const col0 = hold0 + HOLD
  const rest0 = col0 + COLLAPSE
  if (c < hold0) return { t: c, scale: outCubic(seg(c, 0, 0.24)), alive: 0, melting: false }
  if (c < col0) return { t: FORMATION_SECONDS, scale: 1, alive: smooth(seg(c, hold0 - 0.1, hold0 + 0.5)), melting: false }
  if (c < rest0) {
    const k = (c - col0) / COLLAPSE
    return { t: FORMATION_SECONDS * (1 - smooth(k)), scale: 1 - smooth(seg(k, 0.6, 1)), alive: 1 - smooth(seg(k, 0, 0.3)), melting: true }
  }
  return { t: 0, scale: 0, alive: 0, melting: false }
}

export type GlassRobotLoaderProps = {
  /** Tile width in px. */
  width?: number
  /** Tile height in px. */
  height?: number
  /** Corner radius in px. */
  radius?: number
  /** 0-100 for a determinate loader. Leave undefined for an endless loop. */
  progress?: number
  /** Accessible name, also shown under the tile when `showLabel` is true. */
  label?: string
  /** Show the label text under the tile. */
  showLabel?: boolean
  className?: string
  style?: CSSProperties
}

const CSS =
  ".grl-root{display:inline-flex;flex-direction:column;align-items:center;gap:6px}" +
  ".grl-svg{display:block;overflow:visible}" +
  ".grl-chroma{mix-blend-mode:screen}" +
  ".grl-arc{filter:drop-shadow(0 0 5px rgba(127,155,255,.85))}" +
  ".grl-label{font-family:var(--font-geist-mono),ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;letter-spacing:.28em;text-transform:uppercase;opacity:.6}" +
  ".grl-dots span{animation:grl-dot 1.2s infinite both}" +
  ".grl-dots span:nth-child(2){animation-delay:.2s}" +
  ".grl-dots span:nth-child(3){animation-delay:.4s}" +
  "@keyframes grl-dot{0%,80%,100%{opacity:.15}40%{opacity:1}}" +
  "@media (prefers-reduced-motion:reduce){.grl-dots span{animation:none;opacity:.6}}"

const PAD = 28

export default function GlassRobotLoader({
  width = 220,
  height = 170,
  radius = 56,
  progress,
  label = "Loading",
  showLabel = true,
  className,
  style,
}: GlassRobotLoaderProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "")
  const ids = {
    goo: "grl-goo-" + uid,
    clip: "grl-clip-" + uid,
    rim: "grl-rim-" + uid,
    body: "grl-body-" + uid,
    sheen: "grl-sheen-" + uid,
    sides: "grl-sides-" + uid,
    mask: "grl-mask-" + uid,
  }
  const root = useRef<SVGSVGElement | null>(null)
  const progressRef = useRef(progress)
  const repaint = useRef<(() => void) | null>(null)

  useEffect(() => {
    progressRef.current = progress
    repaint.current?.()
  }, [progress])

  useEffect(() => {
    const svg = root.current
    if (!svg) return
    const q = (s: string) => svg.querySelector(s) as SVGElement
    const bevel = [...svg.querySelectorAll(".grl-bevel")] as SVGPathElement[]
    const chroma = [...svg.querySelectorAll(".grl-chroma")] as SVGPathElement[]
    const body = q(".grl-body"),
      clip = q(".grl-cliprect"),
      shell = q(".grl-shell"),
      sheen = q(".grl-sheen")
    const inner = q(".grl-inner"),
      eyes = q(".grl-eyes"),
      logo = q(".grl-logo")
    const eyePaths = [...svg.querySelectorAll(".grl-eye")] as SVGPathElement[]
    const cur: Eye[] = [{ ...HAPPY }, { ...HAPPY }]
    const track = q(".grl-track"),
      arc = q(".grl-arc")
    const offs = [...svg.querySelectorAll("feOffset")] as SVGFEOffsetElement[]
    const sides = [-1, 1].map((s) => ({
      s,
      bar: svg.querySelector(".grl-bar[data-s='" + s + "']") as SVGPathElement,
      top: svg.querySelector(".grl-drop[data-s='" + s + "'][data-e='t']") as SVGCircleElement,
      bot: svg.querySelector(".grl-drop[data-s='" + s + "'][data-e='b']") as SVGCircleElement,
    }))
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)")
    const s = Math.min((Math.max(width, height) * 0.5) / 100, (width * 0.8) / 222, (height * 0.78) / 112)
    const start = performance.now()
    let raf = 0
    let visible = true
    let last = start
    let shown = progressRef.current ?? 0

    const paint = () => {
      const determinate = progressRef.current !== undefined
      const T = (performance.now() - start) / 1000
      const still = reduce.matches
      const tl = still ? { t: FORMATION_SECONDS, scale: 1, alive: 1, melting: false } : timeline(T, !determinate)
      const f = formation(tl.t, width, height, radius)
      if (tl.melting) {
        // the formation is played backwards here: drop its wobble, flash and overshoot
        f.sx = 1
        f.sy = 1
        f.chroma = 0
        f.eyes = Math.min(1, f.eyes)
        f.drops = Math.min(1, f.drops)
      }
      const dt = Math.min(0.1, (performance.now() - last) / 1000)
      last = performance.now()
      shown = still ? (progressRef.current ?? 0) : shown + ((progressRef.current ?? 0) - shown) * (1 - Math.exp(-dt * 7))
      const a = tl.alive * f.bend

      // glow: formation shimmer + a slow breathing pulse while idling
      const pulse = still ? 0 : 0.5 + 0.5 * Math.sin(T * 3.2)
      const glow = still ? 0 : Math.min(1, f.chroma + a * pulse * 0.28)

      const m = Math.min(f.w, f.h)
      const t0 = Math.max(5, m * 0.065)
      const outer = roundRect(f.w, f.h, f.r)
      const innerPath = roundRect(f.w - t0 * 2, f.h - t0 * 2, Math.max(0, f.r - t0))
      const ring = outer + innerPath
      for (const b of bevel) b.setAttribute("d", ring)
      body.setAttribute("d", outer)
      inner.setAttribute("d", innerPath)
      clip.setAttribute("d", innerPath)
      sheen.setAttribute("d", innerPath)
      shell.setAttribute("transform", "scale(" + f.sx * tl.scale + " " + f.sy * tl.scale + ")")

      const spread = glow * 7
      chroma.forEach((c, i) => {
        const dir = i === 0 ? -1 : i === 2 ? 1 : 0
        c.setAttribute("d", outer)
        c.setAttribute("transform", "translate(" + dir * spread + " " + (i === 1 ? -spread * 0.35 : 0) + ")")
        c.style.opacity = String(Math.min(1, glow * 1.2))
        c.setAttribute("stroke-width", String(t0 * 0.9))
      })
      offs[0].setAttribute("dx", String(-glow * 5))
      offs[1].setAttribute("dx", String(glow * 5))

      // rim arc: a comet circling the tile, or a fill that follows `progress`
      const mid = roundRect(f.w - t0, f.h - t0, Math.max(0, f.r - t0 / 2))
      track.setAttribute("d", mid)
      arc.setAttribute("d", mid)
      arc.setAttribute("stroke-width", String(Math.max(2.5, t0 * 0.5)))
      track.setAttribute("stroke-width", String(Math.max(2.5, t0 * 0.5)))
      let len: number
      let off: number
      if (determinate) {
        len = clamp01(shown / 100) * 100
        off = 0
      } else {
        len = 20
        off = -((T * 38) % 100)
      }
      arc.setAttribute("stroke-dasharray", len + " " + (100 - len))
      arc.setAttribute("stroke-dashoffset", String(off))
      arc.style.opacity = len < 0.4 ? "0" : String(a)
      track.style.opacity = String(a * 0.16)

      // the face: bob, look around, blink
      const bob = still ? 0 : Math.sin(T * 2.6) * 2.4 * a
      const look = still ? 0 : Math.sin(T * 0.85) * 7 * a
      const bp = (T % BLINK_EVERY) / BLINK_LEN
      const blink = still || bp >= 1 ? 1 : 1 - 0.92 * Math.sin(bp * Math.PI) * a
      // expression: ease each eye toward the current target, back to happy while forming or melting
      const target = still || tl.alive < 0.5 ? [HAPPY, HAPPY] : EXPRESSIONS[Math.floor(T / EXPRESSION_SECONDS) % EXPRESSIONS.length]
      const k = tl.scale < 0.02 ? 1 : 1 - Math.exp(-dt * 10)
      eyePaths.forEach((el, i) => {
        const c = cur[i]
        const g = target[i]
        c.hw += (g.hw - c.hw) * k
        c.end += (g.end - c.end) * k
        c.apex += (g.apex - c.apex) * k
        c.sw += (g.sw - c.sw) * k
        const cx = i === 0 ? -32 : 32
        el.setAttribute("d", "M" + (cx - c.hw) + " " + c.end + "L" + cx + " " + c.apex + "L" + (cx + c.hw) + " " + c.end)
        el.setAttribute("stroke-width", String(c.sw))
      })
      logo.setAttribute("transform", "translate(0 " + bob + ") scale(" + s + ")")
      eyes.setAttribute("transform", "translate(" + look + " -4) scale(" + f.eyes + " " + f.eyes * blink + ")")
      for (const p of sides) {
        const piece = sidePiece(f, p.s)
        p.bar.setAttribute("d", piece.path || "M0 0")
        p.bar.setAttribute("stroke-width", String(piece.stroke))
        p.bar.style.opacity = piece.path ? "1" : "0"
        p.top.setAttribute("cx", String(piece.top[0]))
        p.top.setAttribute("cy", String(piece.top[1]))
        p.bot.setAttribute("cx", String(piece.bottom[0]))
        p.bot.setAttribute("cy", String(piece.bottom[1]))
        p.top.setAttribute("r", String(Math.max(0, piece.dropR)))
        p.bot.setAttribute("r", String(Math.max(0, piece.dropR)))
      }

      // reduced motion paints a single still frame; otherwise run until scrolled away
      if (visible && !still) raf = requestAnimationFrame(paint)
      else raf = 0
    }

    repaint.current = () => {
      if (!raf) paint()
    }
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && !raf) raf = requestAnimationFrame(paint)
    })
    io.observe(svg)
    raf = requestAnimationFrame(paint)
    return () => {
      repaint.current = null
      cancelAnimationFrame(raf)
      io.disconnect()
    }
  }, [width, height, radius])

  const vw = width + PAD * 2
  const vh = height + PAD * 2
  const sFilter = Math.min((Math.max(width, height) * 0.5) / 100, (width * 0.8) / 222, (height * 0.78) / 112)
  const blur = Math.max(2.5, sFilter * 5.5)
  const channel = (c: number) => {
    const rows = ["0 0 0 0 0", "0 0 0 0 0", "0 0 0 0 0"]
    rows[c] = c === 0 ? "1 0 0 0 0" : c === 1 ? "0 1 0 0 0" : "0 0 1 0 0"
    return rows.join(" ") + " 0 0 0 1 0"
  }
  const pct = progress === undefined ? undefined : Math.round(clamp01(progress / 100) * 100)

  return (
    <div
      className={"grl-root" + (className ? " " + className : "")}
      style={style}
      role="progressbar"
      aria-label={label}
      aria-busy={pct === undefined || pct < 100}
      aria-valuemin={pct === undefined ? undefined : 0}
      aria-valuemax={pct === undefined ? undefined : 100}
      aria-valuenow={pct}
    >
      <style>{CSS}</style>
      <svg ref={root} className="grl-svg" width={vw} height={vh} viewBox={-vw / 2 + " " + -vh / 2 + " " + vw + " " + vh} aria-hidden="true">
        <defs>
          <filter id={ids.goo} x="-30%" y="-30%" width="160%" height="160%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="b" />
            <feColorMatrix in="b" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 24 -10" result="g" />
            <feOffset in="g" dx="0" result="gl" />
            <feOffset in="g" dx="0" result="gr" />
            <feColorMatrix in="gl" values={channel(0)} result="R" />
            <feColorMatrix in="g" values={channel(1)} result="G" />
            <feColorMatrix in="gr" values={channel(2)} result="B" />
            <feBlend in="R" in2="G" mode="screen" result="RG" />
            <feBlend in="RG" in2="B" mode="screen" />
          </filter>
          <linearGradient id={ids.rim} x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" stopColor="#dfe8ff" stopOpacity="0.5" />
            <stop offset="0.3" stopColor="#6c80b8" stopOpacity="0.16" />
            <stop offset="0.75" stopColor="#2c3866" stopOpacity="0.14" />
            <stop offset="1" stopColor="#8fa8ff" stopOpacity="0.42" />
          </linearGradient>
          <radialGradient id={ids.body} cx="0.5" cy="0.38" r="0.75">
            <stop offset="0" stopColor="#0d1120" />
            <stop offset="1" stopColor="#020308" />
          </radialGradient>
          <linearGradient id={ids.sheen} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.08" />
            <stop offset="0.4" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={ids.sides} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.2" stopColor="#fff" />
            <stop offset="0.34" stopColor="#fff" stopOpacity="0.12" />
            <stop offset="0.66" stopColor="#fff" stopOpacity="0.12" />
            <stop offset="0.8" stopColor="#fff" />
            <stop offset="1" stopColor="#fff" />
          </linearGradient>
          <mask id={ids.mask} maskContentUnits="objectBoundingBox">
            <rect x="0" y="0" width="1" height="1" fill={"url(#" + ids.sides + ")"} />
          </mask>
          <clipPath id={ids.clip}>
            <path className="grl-cliprect" d="" />
          </clipPath>
        </defs>
        <g className="grl-shell">
          <path className="grl-body" d="" fill={"url(#" + ids.body + ")"} />
          <path className="grl-bevel" d="" fill={"url(#" + ids.rim + ")"} fillRule="evenodd" />
          <path className="grl-bevel" d="" fill="none" stroke="#c9d6ff" strokeOpacity="0.55" strokeWidth="1.4" />
          <path className="grl-inner" d="" fill="none" stroke="#a9bcff" strokeOpacity="0.35" strokeWidth="1" />
          <g mask={"url(#" + ids.mask + ")"}>
            <path className="grl-chroma" d="" fill="none" stroke="#ff2a55" strokeWidth="5" style={{ opacity: 0 }} />
            <path className="grl-chroma" d="" fill="none" stroke="#2affa0" strokeWidth="5" style={{ opacity: 0 }} />
            <path className="grl-chroma" d="" fill="none" stroke="#3d63ff" strokeWidth="5" style={{ opacity: 0 }} />
          </g>
          <path className="grl-track" d="" pathLength={100} fill="none" stroke="#a9bcff" style={{ opacity: 0 }} />
          <path className="grl-arc" d="" pathLength={100} fill="none" stroke="#bccaff" strokeLinecap="round" style={{ opacity: 0 }} />
          <g clipPath={"url(#" + ids.clip + ")"}>
            <path className="grl-sheen" d="" fill={"url(#" + ids.sheen + ")"} />
            <g filter={"url(#" + ids.goo + ")"}>
              <g className="grl-logo">
                <g className="grl-eyes">
                  <path className="grl-eye" d="M-52 10L-32 -12L-12 10" fill="none" stroke="#fff" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
                  <path className="grl-eye" d="M12 10L32 -12L52 10" fill="none" stroke="#fff" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
                </g>
                {[-1, 1].map((s) => (
                  <g key={s}>
                    <path className="grl-bar" data-s={s} d="M0 0" fill="none" stroke="#fff" strokeWidth="22" strokeLinecap="round" style={{ opacity: 0 }} />
                    <circle className="grl-drop" data-s={s} data-e="t" r="0" fill="#fff" />
                    <circle className="grl-drop" data-s={s} data-e="b" r="0" fill="#fff" />
                  </g>
                ))}
              </g>
            </g>
          </g>
        </g>
      </svg>
      {showLabel ? (
        <span className="grl-label" aria-hidden="true">
          {label}
          <span className="grl-dots">
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
          {pct === undefined ? null : <span style={{ marginLeft: 10 }}>{pct}%</span>}
        </span>
      ) : null}
    </div>
  )
}
