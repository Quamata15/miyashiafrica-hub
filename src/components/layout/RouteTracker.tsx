// Sends a page view to the ad and audience tags on each route change (only if consent was given).
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { trackPageView } from "@/lib/tracking";

export default function RouteTracker() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    // Wait for the page to set its title.
    const t = window.setTimeout(() => trackPageView(pathname + search), 600);
    return () => window.clearTimeout(t);
  }, [pathname, search]);
  return null;
}
