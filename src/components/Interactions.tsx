// Small interface touches, driven by data attributes so pages opt in where it helps:
//   data-magnetic   the element leans toward the pointer (main calls to action)
//   data-tilt       the card tilts in 3D under the pointer (photo tiles)
//   data-spotlight  a soft light follows the pointer inside the card (CSS reads --mx / --my)
//   data-reveal     the block fades up the first time it scrolls into view
// plus smooth gliding to in-page sections, a "back to top" button on long pages and, on the home page only, a ring that trails the mouse.
// One delegated listener, no per-frame work when idle; nothing moves on touch screens or under reduced motion.
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { ArrowUp } from "lucide-react";
import { useT } from "@/lib/i18n";

const finePointer = () => typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function usePointerEffects() {
  useEffect(() => {
    if (!finePointer() || reduced()) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    let active: HTMLElement[] = [];

    const reset = (el: HTMLElement) => {
      if (el.dataset.magnetic !== undefined || el.dataset.tilt !== undefined) el.style.transform = "";
      el.removeAttribute("data-pointer-in");
    };

    const apply = () => {
      frame = 0;
      const e = last;
      if (!e) return;
      const target = e.target instanceof Element ? e.target : null;
      const now: HTMLElement[] = [];
      const mag = target?.closest<HTMLElement>("[data-magnetic]");
      const tilt = target?.closest<HTMLElement>("[data-tilt]");
      const spot = target?.closest<HTMLElement>("[data-spotlight]");
      if (mag) {
        const r = mag.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
        const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
        mag.style.transform = `translate(${(dx * 6).toFixed(1)}px, ${(dy * 4).toFixed(1)}px)`;
        now.push(mag);
      }
      if (tilt && tilt !== mag) {
        const r = tilt.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        tilt.style.transform = `perspective(700px) rotateX(${(-py * 8).toFixed(2)}deg) rotateY(${(px * 8).toFixed(2)}deg) translateY(-3px)`;
        now.push(tilt);
      }
      if (spot) {
        const r = spot.getBoundingClientRect();
        spot.style.setProperty("--mx", `${e.clientX - r.left}px`);
        spot.style.setProperty("--my", `${e.clientY - r.top}px`);
        spot.setAttribute("data-pointer-in", "");
        now.push(spot);
      }
      for (const el of active) if (!now.includes(el)) reset(el);
      active = now;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      last = e;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => { for (const el of active) reset(el); active = []; };

    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      onLeave();
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
    };
  }, []);
}

function useScrollReveal(pathname: string) {
  useEffect(() => {
    const show = (el: Element) => el.setAttribute("data-revealed", "");
    if (reduced() || typeof IntersectionObserver === "undefined") {
      document.querySelectorAll("[data-reveal]").forEach(show);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) { show(en.target); io.unobserve(en.target); }
    }, { rootMargin: "0px 0px -8% 0px" });
    const scan = () => document.querySelectorAll("[data-reveal]:not([data-revealed])").forEach((el) => io.observe(el));
    scan();
    // Lazy sections arrive after the first paint.
    const mo = new MutationObserver(() => scan());
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [pathname]);
}

// Links to a section of the current page ("#espaces", "/#espaces" while on "/") glide there instead of jumping.
function useSmoothAnchors() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href*='#']") : null;
      if (!a) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname || url.hash.length < 2) return;
      const el = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!el) return;
      e.preventDefault();
      el.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
      window.history.replaceState(window.history.state, "", url.hash);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
}

function CursorRing() {
  const ring = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ring.current;
    if (!el) return;
    let x = -100, y = -100, tx = -100, ty = -100, frame = 0;
    const loop = () => {
      x += (tx - x) * 0.22; y += (ty - y) * 0.22;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.3 ? requestAnimationFrame(loop) : 0;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX; ty = e.clientY;
      const t = e.target instanceof Element ? e.target : null;
      el.toggleAttribute("data-hover", !!t?.closest("a, button, [role=button], [role=link], input, select, textarea, label"));
      el.style.opacity = "1";
      if (!frame) frame = requestAnimationFrame(loop);
    };
    const hide = () => { el.style.opacity = "0"; };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", hide);
    return () => { cancelAnimationFrame(frame); document.removeEventListener("pointermove", onMove); document.documentElement.removeEventListener("pointerleave", hide); };
  }, []);
  return <div ref={ring} className="cursor-ring" aria-hidden />;
}

function BackToTop() {
  const { t } = useT();
  const [show, setShow] = useState(false);
  useEffect(() => {
    let frame = 0;
    const check = () => { frame = 0; setShow(window.scrollY > window.innerHeight * 1.2); };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(check); };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", onScroll); };
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" })}
      aria-label={t("Revenir en haut de la page")}
      title={t("Revenir en haut de la page")}
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
      className={`no-print fixed bottom-24 left-4 z-40 grid h-11 w-11 place-items-center rounded-full border border-foreground/10 bg-background/90 text-foreground shadow-elevated backdrop-blur transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/60 hover:text-primary md:bottom-6 md:left-6 ${show ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"}`}
    >
      <ArrowUp className="h-5 w-5" />
    </button>
  );
}

export default function Interactions() {
  const { pathname } = useLocation();
  const [cursor, setCursor] = useState(false);
  usePointerEffects();
  useScrollReveal(pathname);
  useSmoothAnchors();
  useEffect(() => { setCursor(finePointer() && !reduced()); }, []);
  // Full-screen tools (admin, kitchen screen, chat) keep their own scrolling: no floating button there.
  const quiet = /^\/(admin|messages|caisse|restaurants\/cuisine)/.test(pathname);
  return (
    <>
      {!quiet && <BackToTop />}
      {cursor && pathname === "/" && <CursorRing />}
    </>
  );
}
