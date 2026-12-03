// Phone number with country code. The value given to onChange is in international format (+22890123456).
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

export const COUNTRY_CODES = [
  { code: "228", label: "🇹🇬 +228" }, { code: "229", label: "🇧🇯 +229" }, { code: "225", label: "🇨🇮 +225" },
  { code: "221", label: "🇸🇳 +221" }, { code: "223", label: "🇲🇱 +223" }, { code: "226", label: "🇧🇫 +226" },
  { code: "227", label: "🇳🇪 +227" }, { code: "224", label: "🇬🇳 +224" }, { code: "233", label: "🇬🇭 +233" },
  { code: "234", label: "🇳🇬 +234" }, { code: "237", label: "🇨🇲 +237" }, { code: "241", label: "🇬🇦 +241" },
  { code: "242", label: "🇨🇬 +242" }, { code: "243", label: "🇨🇩 +243" }, { code: "235", label: "🇹🇩 +235" },
  { code: "236", label: "🇨🇫 +236" }, { code: "33", label: "🇫🇷 +33" }, { code: "32", label: "🇧🇪 +32" }, { code: "41", label: "🇨🇭 +41" },
];

/** Builds +<country><number>, dropping spaces and a leading 0 of the national number. */
export function toInternational(country: string, national: string): string {
  const n = national.replace(/\D/g, "").replace(/^0+/, "");
  return n ? `+${country}${n}` : "";
}

export function isValidPhone(e164: string): boolean {
  return /^\+\d{9,15}$/.test(e164);
}

export default function PhoneField({ id, onChange, required }: { id: string; onChange: (e164: string) => void; required?: boolean }) {
  const [country, setCountry] = useState("228");
  const [national, setNational] = useState("");
  useEffect(() => { onChange(toInternational(country, national)); }, [country, national, onChange]);
  return (
    <div className="flex gap-2">
      <select aria-label="Indicatif du pays" value={country} onChange={(e) => setCountry(e.target.value)}
        className="h-10 rounded-md border border-input bg-background px-2 text-sm shrink-0">
        {COUNTRY_CODES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
      </select>
      <Input id={id} type="tel" inputMode="tel" autoComplete="tel-national" placeholder="90 12 34 56" value={national}
        onChange={(e) => setNational(e.target.value)} required={required} maxLength={16} />
    </div>
  );
}
