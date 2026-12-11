// Opens a page on the exact item a notification is about: reads ?param=<id>, waits for the element
// `#<prefix>-<id>` to appear (data loads after the page), scrolls to it and highlights it for a few seconds.
import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";

export function useFocusTarget(param: string, prefix: string) {
  const [params] = useSearchParams();
  const id = params.get(param);
  useEffect(() => {
    if (!id || !/^[\w-]{4,64}$/.test(id)) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.getElementById(`${prefix}-${id}`);
      if (el || ++tries > 40) {
        window.clearInterval(timer);
        if (!el) return;
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
        el.classList.add("focus-flash");
        if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
        el.focus({ preventScroll: true });
        window.setTimeout(() => el.classList.remove("focus-flash"), 3200);
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [id, prefix]);
  return id;
}
