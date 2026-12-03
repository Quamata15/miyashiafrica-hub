// Anti-spam trap: an off-screen field people never see or reach with the keyboard, but that form-filling
// bots fill in. A submission with this field filled is silently dropped (see isBotSubmission).
export const HONEYPOT_NAME = "website";

export default function Honeypot() {
  return (
    <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", top: "auto", width: 1, height: 1, overflow: "hidden" }}>
      <label htmlFor={`hp-${HONEYPOT_NAME}`}>Ne pas remplir ce champ</label>
      <input id={`hp-${HONEYPOT_NAME}`} type="text" name={HONEYPOT_NAME} tabIndex={-1} autoComplete="off" defaultValue="" />
    </div>
  );
}

export function isBotSubmission(e: { currentTarget: EventTarget | null }): boolean {
  const form = e.currentTarget instanceof HTMLFormElement ? e.currentTarget : null;
  const v = form ? new FormData(form).get(HONEYPOT_NAME) : null;
  return typeof v === "string" && v.trim() !== "";
}
