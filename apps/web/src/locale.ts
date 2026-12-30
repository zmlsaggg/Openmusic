/**
 * Where is the listener?
 *
 * Used to pick the local chart shelf. Keyless IP geolocation first, then the
 * browser locale region, then a neutral fallback. The detected country is
 * cached and can be overridden from the chart page.
 */

const COUNTRY_KEY = "openmusic:country";
const COUNTRY_CACHE_MS = 7 * 24 * 60 * 60 * 1000;

export type CountryInfo = {
  code: string;
  name: string;
  source: "saved" | "geo" | "locale" | "fallback";
};

type StoredCountry = { code: string; at: number; source?: CountryInfo["source"] };

const GEO_ENDPOINTS = [
  "https://get.geojs.io/v1/ip/country.json",
  "https://ipwho.is/",
];

function fromLocale(): string | null {
  if (typeof navigator === "undefined") return null;
  const candidates = [navigator.language, ...(navigator.languages ?? [])];
  for (const tag of candidates) {
    if (typeof tag !== "string") continue;
    try {
      const region = new Intl.Locale(tag).region;
      if (region && /^[A-Z]{2}$/.test(region)) return region;
    } catch {
      const match = /-([A-Z]{2})\b/.exec(tag);
      if (match) return match[1];
    }
  }
  return null;
}

export function countryName(code: string): string {
  try {
    const names = new Intl.DisplayNames(["ru"], { type: "region" });
    return names.of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

function readStored(): StoredCountry | null {
  try {
    const raw = window.localStorage.getItem(COUNTRY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredCountry;
    return parsed && typeof parsed.code === "string" && /^[A-Za-z]{2}$/.test(parsed.code) ? parsed : null;
  } catch {
    return null;
  }
}

export function getSavedCountry(): CountryInfo | null {
  const stored = readStored();
  if (!stored || stored.source !== "saved") return null;
  return { code: stored.code.toLowerCase(), name: countryName(stored.code), source: "saved" };
}

export function saveCountry(code: string): CountryInfo {
  const normalized = code.trim().toLowerCase();
  try {
    window.localStorage.setItem(COUNTRY_KEY, JSON.stringify({ code: normalized, at: Date.now(), source: "saved" } satisfies StoredCountry));
  } catch {
    // Storage is optional.
  }
  return { code: normalized, name: countryName(normalized), source: "saved" };
}

async function detectFromGeo(): Promise<string | null> {
  for (const endpoint of GEO_ENDPOINTS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2600);
    try {
      const response = await fetch(endpoint, { signal: controller.signal, headers: { Accept: "application/json" } });
      if (!response.ok) continue;
      const payload = (await response.json()) as { country?: unknown; country_code?: unknown };
      const value = typeof payload.country === "string"
        ? payload.country
        : typeof payload.country_code === "string"
          ? payload.country_code
          : "";
      if (/^[A-Za-z]{2}$/.test(value)) return value.toLowerCase();
    } catch {
      // Try the next provider.
    } finally {
      window.clearTimeout(timer);
    }
  }
  return null;
}

export async function detectCountry(): Promise<CountryInfo> {
  const saved = getSavedCountry();
  if (saved) return saved;

  const stored = readStored();
  if (stored && Date.now() - (stored.at ?? 0) < COUNTRY_CACHE_MS) {
    return { code: stored.code.toLowerCase(), name: countryName(stored.code), source: stored.source ?? "geo" };
  }

  const geo = await detectFromGeo();
  const code = geo ?? fromLocale() ?? "us";
  const source: CountryInfo["source"] = geo ? "geo" : fromLocale() ? "locale" : "fallback";
  try {
    window.localStorage.setItem(COUNTRY_KEY, JSON.stringify({ code, at: Date.now(), source } satisfies StoredCountry));
  } catch {
    // Ignore.
  }
  return { code, name: countryName(code), source };
}
