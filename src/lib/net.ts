// Low-connectivity helpers: in data saver mode (or on 2G) the app polls less often and asks the network less.
export const saver = () => typeof document !== "undefined" && document.documentElement.hasAttribute("data-saver");

/** Polling interval: doubled in data saver mode. */
export const pollMs = (base: number) => (saver() ? base * 2 : base);
