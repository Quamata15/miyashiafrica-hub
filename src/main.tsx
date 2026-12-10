import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import { ThemeProvider } from "next-themes";
import App from "./App.tsx";
import "./index.css";
import { installGlobalErrorHandlers } from "./lib/monitoring";
import { reloadLatest } from "./lib/freshness";
import { applyDisplay } from "./lib/display";
import { startWebVitals } from "./lib/vitals";

installGlobalErrorHandlers();
startWebVitals();

// The tags written in index.html are for crawlers that do not run JavaScript; each page sets its own.
document.querySelectorAll("meta[data-static]").forEach((m) => m.remove());

// When a new version of the app is installed (service worker), reload once so people see it
// right away instead of the copy kept on the phone.
if ("serviceWorker" in navigator) {
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  });
}

// A page of the old version that no longer exists on the server (after an update): load the new one.
window.addEventListener("vite:preloadError", (e) => { e.preventDefault(); reloadLatest(); });

applyDisplay();
createRoot(document.getElementById("root")!).render(
  <HelmetProvider>
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <App />
    </ThemeProvider>
  </HelmetProvider>
);
