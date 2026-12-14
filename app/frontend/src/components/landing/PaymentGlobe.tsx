"use client";

import { useEffect, useRef, useState } from "react";
import createGlobe, { type Arc } from "cobe";
import { useReducedMotion } from "framer-motion";

/**
 * Lit, dotted globe with payment arcs travelling between cities.
 * Purely decorative: the routes and amounts are illustrative, not live data.
 */

type City = { name: string; at: [number, number] };

const C: Record<string, City> = {
  lon: { name: "London", at: [51.5074, -0.1278] },
  nyc: { name: "New York", at: [40.7128, -74.006] },
  mia: { name: "Miami", at: [25.7617, -80.1918] },
  sao: { name: "São Paulo", at: [-23.5505, -46.6333] },
  lag: { name: "Lagos", at: [6.5244, 3.3792] },
  dxb: { name: "Dubai", at: [25.2048, 55.2708] },
  mnl: { name: "Manila", at: [14.5995, 120.9842] },
  sgp: { name: "Singapore", at: [1.3521, 103.8198] },
  mlt: { name: "Malta", at: [35.8989, 14.5146] },
  mex: { name: "Mexico City", at: [19.4326, -99.1332] },
  tor: { name: "Toronto", at: [43.6532, -79.3832] },
  cpt: { name: "Cape Town", at: [-33.9249, 18.4241] },
};

const routes: { from: City; to: City; amount: string }[] = [
  { from: C.lon, to: C.lag, amount: "2,400.00" },
  { from: C.nyc, to: C.sao, amount: "18,250.00" },
  { from: C.mlt, to: C.dxb, amount: "640.50" },
  { from: C.dxb, to: C.mnl, amount: "1,120.00" },
  { from: C.tor, to: C.mex, amount: "7,900.00" },
  { from: C.lon, to: C.nyc, amount: "32,000.00" },
  { from: C.sgp, to: C.mnl, amount: "410.75" },
  { from: C.mia, to: C.sao, amount: "5,300.00" },
  { from: C.mlt, to: C.cpt, amount: "960.00" },
  { from: C.nyc, to: C.lon, amount: "12,480.00" },
];

const BLUE: [number, number, number] = [0.36, 0.52, 1];
const ROUTE_MS = 2600; // one transfer's travel time
const STAGGER_MS = 1300; // gap between transfers starting

export function PaymentGlobe() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const [active, setActive] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    let size = wrap.offsetWidth;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const markers = Object.values(C).map((c) => ({
      location: c.at,
      size: 0.035,
    }));

    let globe: ReturnType<typeof createGlobe>;
    try {
      globe = createGlobe(canvas, {
        devicePixelRatio: dpr,
        width: size * dpr,
        height: size * dpr,
        phi: 0.35,
        theta: 0.22,
        dark: 1,
        diffuse: 2.6,
        mapSamples: 20000,
        mapBrightness: 9,
        mapBaseBrightness: 0.06,
        baseColor: [0.42, 0.42, 0.45],
        markerColor: [1, 1, 1],
        glowColor: [0.1, 0.1, 0.12],
        markers,
        markerElevation: 0.01,
        arcs: [],
        arcColor: BLUE,
        arcWidth: 0.6,
        arcHeight: 0.28,
      });
    } catch {
      // No WebGL: the stage still reads fine without the globe.
      return;
    }

    const onResize = () => {
      size = wrap.offsetWidth;
      globe.update({ width: size * dpr, height: size * dpr });
    };
    window.addEventListener("resize", onResize);

    // Static composition when motion is reduced: a few finished arcs, no spin.
    if (reduceMotion) {
      globe.update({
        arcs: routes.slice(0, 4).map((r) => ({ from: r.from.at, to: r.to.at })),
      });
      return () => {
        window.removeEventListener("resize", onResize);
        globe.destroy();
      };
    }

    let raf = 0;
    let phi = 0.35;
    let visible = true;
    let lastActive = -1;
    const start = performance.now();
    const cycle = routes.length * STAGGER_MS;

    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
      },
      { threshold: 0 },
    );
    io.observe(wrap);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      phi += 0.0016;
      const elapsed = (now - start) % cycle;
      const arcs: Arc[] = [];
      routes.forEach((r, i) => {
        // time since this route last started, wrapping around the cycle
        const since = (elapsed - i * STAGGER_MS + cycle) % cycle;
        if (since > ROUTE_MS) return;
        const p = since / ROUTE_MS;
        // draw in over the first 60%, then the tail catches up and it fades out
        const head = Math.min(1, p / 0.6);
        const tail = Math.max(0, (p - 0.45) / 0.55);
        arcs.push({ from: r.from.at, to: r.to.at, progress: [tail, head] });
      });
      globe.update({ phi, arcs });

      const current = Math.floor(elapsed / STAGGER_MS) % routes.length;
      if (current !== lastActive) {
        lastActive = current;
        setActive(current);
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", onResize);
      globe.destroy();
    };
  }, [reduceMotion]);

  const r = routes[active];

  return (
    <div className="relative mx-auto w-full max-w-[880px]" aria-hidden>
      <div ref={wrapRef} className="relative aspect-square w-full">
        <canvas
          ref={canvasRef}
          className="h-full w-full"
          style={{ contain: "layout paint size" }}
        />
      </div>

      {/* transfer ticker — sits over the globe's upper third */}
      <div className="pointer-events-none absolute inset-x-0 top-[13%] flex justify-center px-4">
        <div
          key={active}
          className="fade-in flex items-center gap-3 rounded-full border border-white/10 bg-[#1b1b1d]/90 py-2 pl-3 pr-4 text-[12.5px] text-white backdrop-blur"
          style={{ fontFamily: "var(--font-jetbrains), monospace" }}
        >
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-2 w-2 animate-ping rounded-full bg-[#5c85ff] opacity-70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#5c85ff]" />
          </span>
          <span className="text-white/60">
            {r.from.name} <span className="text-white/35">→</span> {r.to.name}
          </span>
          <span className="tabular-nums">{r.amount} USDC</span>
          <span className="hidden text-white/45 sm:inline">settled &lt;1s</span>
        </div>
      </div>
    </div>
  );
}
