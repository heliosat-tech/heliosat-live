/** WGS84 geodetic coordinates; flattened in altitude, latitude, longitude order. */
export type DensityGrid = {
  latitudes: number[];
  longitudes: number[];
  altitudes_km: number[];
  log10_density_kg_m3: number[];
};

export type DensityInputs = {
  f107_sfu: number;
  f107a_sfu: number;
  f107_date: string;
  f107a_start_date: string;
  f107a_end_date: string;
  f107a_basis: "trailing_81_completed_days";
  ap: number;
  ap_time: string;
  ap_age_hours: number;
  ap_status: "provisional" | "definitive" | "unknown";
  ap_history: number[];
  ap_history_basis: "3_hour_history_with_latest_available_interval_persistence";
  ap_daily_basis: "previous_completed_day";
  ap_held_intervals: number;
  fetched_at: string;
};

export type DensitySnapshot = {
  status: "fresh" | "stale" | "unavailable";
  valid_at: string;
  generated_at: string;
  model: string;
  model_version: "NRLMSISE-00";
  quantity: "neutral_mass_density";
  grid: DensityGrid | null;
  inputs: DensityInputs | null;
  warnings: string[];
  source_urls: { model: string; indices: string; solar_flux: string; geomagnetic: string };
  attribution: string;
};
