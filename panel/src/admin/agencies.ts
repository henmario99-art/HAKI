// Explicit extension: the Node tests import this file.
// Pedidos Express agencies and fixed points (see supabase/functions/haki-agencias).
import { normalizeText } from "./model.ts";

export interface Agency {
  name: string;
  department: string;
  kind: "agencia" | "punto";
  /** The carrier's own poster: place, address and hours. */
  image?: string;
}
export const AGENCY_LIMIT = 5;
export const AGENCY_MIN_QUERY = 2;

/** Keeps only well-formed entries of an answer from the network or the cache. */
export function readAgencies(value: unknown): Agency[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (a): a is Agency =>
      !!a && typeof a.name === "string" && !!a.name && typeof a.department === "string" && (a.kind === "agencia" || a.kind === "punto"),
  );
}

/** The agency a destination names, written exactly (accents and case aside). */
export function agencyNamed(list: Agency[], text: string): Agency | undefined {
  const name = normalizeText(text);
  return name ? list.find((a) => normalizeText(a.name) === name) : undefined;
}

/** Every typed word must appear in the name or the department; what starts
 * with the text goes first, then agencies before fixed points. */
export function searchAgencies(list: Agency[], text: string, limit = AGENCY_LIMIT): Agency[] {
  const query = normalizeText(text);
  if (query.length < AGENCY_MIN_QUERY) return [];
  const words = query.split(" ");
  const matches: { agency: Agency; rank: number }[] = [];
  for (const agency of list) {
    const name = normalizeText(agency.name);
    const place = `${name} ${normalizeText(agency.department)}`;
    if (!words.every((w) => place.includes(w))) continue;
    let rank = 4;
    if (name === query) rank = 0;
    else if (name.startsWith(query)) rank = 1;
    else if (` ${name}`.includes(` ${query}`)) rank = 2;
    else if (words.every((w) => name.includes(w))) rank = 3;
    matches.push({ agency, rank });
  }
  return matches
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.agency.kind.localeCompare(b.agency.kind) ||
        a.agency.name.localeCompare(b.agency.name, "es"),
    )
    .slice(0, limit)
    .map((m) => m.agency);
}
