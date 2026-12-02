export type Place = { kind: "region" | "country" | "city"; slug: string; name: string; in: string; pay: string; code?: string; country?: string; match: string[] };
export const COUNTRIES: { slug: string; code: string; name: string; in: string; pay: string; cities: string[] }[];
export const CITIES: Record<string, { name: string; country: string; match: string[] }>;
export const WEST_AFRICA: string;
export function placeOf(slug: string): Place | null;
export function placeFilter(place: Place | null): string;
export function landingCopy(place: Place, cat: { name: string; slug: string } | null, count: number): { title: string; h1: string; description: string; intro: string[]; faq: [string, string][] };
