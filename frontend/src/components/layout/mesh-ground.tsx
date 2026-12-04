"use client";

/**
 * The colour field under everything: a slow WebGL mesh gradient (Paper Shaders) in night-map
 * blues and deep teal, with a touch of signal amber. Grain keeps it from looking like a flat
 * gradient. It follows the theme, stops when motion is off, and Paper pauses it off screen.
 */
import { MeshGradient } from "@paper-design/shaders-react";
import { useEffect, useState } from "react";
import { useMotionEnabled } from "@/lib/hooks";

const DARK = ["#090c12", "#0c2340", "#0a3a4a", "#12151b", "#2a2412"];
const LIGHT = ["#f3f4f6", "#dce8f6", "#dff0ea", "#f7f8fa", "#f6ecd8"];

function useThemeState() {
  const [state, setState] = useState({ dark: true, hero: false });
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setState({ dark: root.classList.contains("dark"), hero: root.dataset.backdrop === "hero" });
    read();
    const mo = new MutationObserver(read);
    mo.observe(root, { attributes: true, attributeFilter: ["class", "data-backdrop"] });
    return () => mo.disconnect();
  }, []);
  return state;
}

export function MeshGround() {
  const motionOn = useMotionEnabled();
  const { dark, hero } = useThemeState();
  return (
    <MeshGradient
      className="absolute inset-0 transition-opacity duration-1000"
      style={{ width: "100%", height: "100%", opacity: hero ? 1 : 0.8 }}
      colors={dark ? DARK : LIGHT}
      distortion={0.85}
      swirl={0.35}
      grainMixer={0.18}
      grainOverlay={dark ? 0.12 : 0.06}
      speed={motionOn ? 0.12 : 0}
      minPixelRatio={1}
      maxPixelCount={1600 * 900}
    />
  );
}
