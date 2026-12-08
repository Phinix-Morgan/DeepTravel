import { apiRequest } from "./apiClient";

export const DEFAULT_HERO_IMAGE_URL =
  "https://images.unsplash.com/photo-1595815771614-ade9d652a65d";

const SETTINGS_CACHE_KEY =
  "deeptravel_site_settings";

function readCache() {
  try {
    const stored = localStorage.getItem(
      SETTINGS_CACHE_KEY
    );

    if (!stored) {
      return null;
    }

    const parsed = JSON.parse(stored);

    return parsed &&
      typeof parsed.heroImageUrl === "string" &&
      parsed.heroImageUrl
      ? { heroImageUrl: parsed.heroImageUrl }
      : null;
  } catch {
    return null;
  }
}

let cachedSettings = readCache();

export const getCachedSiteSettings = () =>
  cachedSettings;

export function setCachedSiteSettings(settings) {
  if (!settings?.heroImageUrl) {
    return;
  }

  cachedSettings = {
    heroImageUrl: settings.heroImageUrl,
  };

  try {
    localStorage.setItem(
      SETTINGS_CACHE_KEY,
      JSON.stringify(cachedSettings)
    );
  } catch {
    return;
  }
}

export async function getSiteSettings() {
  const settings = await apiRequest("/settings");

  if (settings?.heroImageUrl) {
    setCachedSiteSettings(settings);
  }

  return settings;
}
