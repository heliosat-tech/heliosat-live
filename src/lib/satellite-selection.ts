export const SATELLITE_SELECTION_KEY = "heliosat.satellite-selection.v1";
export const MAX_SELECTED_SATELLITES = 8;
export type SatelliteChoice = { id: number; name: string };
export type SatelliteSelection = { items: SatelliteChoice[]; focusedId: number | null };

// Only preferences are stored. Orbital elements must always come from the catalog.
export function parseSatelliteSelection(raw: string | null): SatelliteSelection | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || !("items" in value) || !Array.isArray(value.items)) return null;
    const items: SatelliteChoice[] = [];
    for (const item of value.items) {
      if (!item || !Number.isSafeInteger(item.id) || item.id <= 0 || item.id > 999999999 || typeof item.name !== "string" || !item.name.trim()) continue;
      if (!items.some(existing => existing.id === item.id)) items.push({ id: item.id, name: item.name.trim().slice(0, 150) });
      if (items.length === MAX_SELECTED_SATELLITES) break;
    }
    if (value.items.length && !items.length) return null;
    const focusedId = "focusedId" in value && items.some(item => item.id === value.focusedId) ? value.focusedId as number : items[0]?.id ?? null;
    return { items, focusedId };
  } catch { return null; }
}
