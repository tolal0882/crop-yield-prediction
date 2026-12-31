import type { QueryClient } from "@tanstack/react-query";
import type { GeoBoundary } from "../../components/maps/FarmMap";

export type LocationRecord = {
  id: number;
  country: string;
  province: string;
  district: string | null;
  commune: string | null;
  village: string | null;
  latitude: number | null;
  longitude: number | null;
  elevation_m: number | null;
  boundary_geojson: GeoBoundary | null;
  data_source: string | null;
  status: string;
  archived_at: string | null;
  display_name: string;
  farm_count: number;
  farm_names: string[];
};

export type FarmStats = {
  total_zones: number;
  total_blocks: number;
  active_batches: number;
  planted_area_ha: number;
  cultivated_crops: string[];
  active_cycles: number;
  verified_production_kg: number | null;
};

export type ManagerUser = {
  id: number;
  name: string;
  email: string;
  role: string;
};

export type FarmRecord = {
  id: number;
  code: string | null;
  name: string;
  farm_type: string | null;
  total_area_ha: number | null;
  manager_user_id: number | null;
  manager_name: string | null;
  location_id: number;
  location_label: string;
  province: string | null;
  district: string | null;
  latitude: number | null;
  longitude: number | null;
  description: string | null;
  status: string;
  registered_on: string | null;
  boundary_geojson: GeoBoundary | null;
  archived_at: string | null;
  stats: FarmStats;
};

export type ZoneRecord = {
  id: number;
  farm_id: number;
  farm_name: string;
  code: string | null;
  name: string;
  area_ha: number | null;
  description: string | null;
  boundary_geojson: GeoBoundary | null;
  status: string;
  archived_at: string | null;
  block_count: number;
  total_block_area_ha: number;
  active_batch_count: number;
  verified_production_kg: number | null;
};

export type BlockRecord = {
  id: number;
  farm_id: number;
  farm_name: string;
  zone_id: number;
  zone_name: string;
  code: string | null;
  name: string;
  area_ha: number | null;
  soil_type: string | null;
  irrigation_type: string | null;
  boundary_geojson: GeoBoundary | null;
  status: string;
  notes: string | null;
  archived_at: string | null;
  active_batch_count: number;
  current_crop: string | null;
  current_variety: string | null;
  current_batch_code: string | null;
};

export type CycleRecord = {
  id: number;
  farm_id: number;
  farm_name: string;
  code: string | null;
  name: string;
  season: string;
  year: number;
  planned_start_date: string | null;
  planned_end_date: string | null;
  actual_start_date: string | null;
  actual_end_date: string | null;
  status: string;
  objectives: string | null;
  notes: string | null;
  archived_at: string | null;
  batch_count: number;
  cultivated_area_ha: number;
  crops: string[];
  verified_production_kg: number | null;
  forecast_count: number;
};

export type BatchRecord = {
  id: number;
  farm_id: number;
  farm_name: string;
  zone_id: number | null;
  zone_name: string;
  block_id: number;
  block_name: string;
  block_area_ha: number | null;
  cycle_id: number;
  cycle_name: string;
  crop_id: number | null;
  crop_name: string;
  variety_id: number;
  variety_name: string;
  code: string;
  planned_planting_date: string | null;
  planted_on: string | null;
  transplanted_on: string | null;
  planted_area_ha: number | null;
  plant_count: number | null;
  expected_harvest_date: string | null;
  completed_on: string | null;
  status: string;
  notes: string | null;
  archived_at: string | null;
  dap: number | null;
  dat: number | null;
  effective_planting_date: string | null;
  pre_season_ready: boolean;
  in_season_ready: boolean;
};

export type CambodiaGeoResponse = {
  country: string;
  provenance: string;
  notes: string;
  provinces: {
    code: string;
    name: string;
    districts: {
      name: string;
      communes?: string[];
    }[];
  }[];
};

export const OPERATIONAL_STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "fallow", label: "Fallow" },
  { value: "maintenance", label: "Maintenance" },
];

export const BATCH_STATUS_OPTIONS = [
  { value: "planned", label: "Planned" },
  { value: "planted", label: "Planted" },
  { value: "growing", label: "Growing" },
  { value: "harvesting", label: "Harvesting" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export const CYCLE_STATUS_OPTIONS = [
  { value: "planned", label: "Planned" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
];

export function invalidateFarmData(client: QueryClient) {
  void client.invalidateQueries({ queryKey: ["fm-locations"] });
  void client.invalidateQueries({ queryKey: ["fm-farms"] });
  void client.invalidateQueries({ queryKey: ["fm-zones"] });
  void client.invalidateQueries({ queryKey: ["fm-blocks"] });
  void client.invalidateQueries({ queryKey: ["fm-cycles"] });
  void client.invalidateQueries({ queryKey: ["fm-batches"] });
  void client.invalidateQueries({ queryKey: ["fm-detail"] });
  void client.invalidateQueries({ queryKey: ["filters-options"] });
  void client.invalidateQueries({ queryKey: ["options"] });
  void client.invalidateQueries({ queryKey: ["dashboard"] });
  void client.invalidateQueries({ queryKey: ["fm-import-history"] });
}

export function fmtNum(value: number | null | undefined, suffix = ""): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${suffix}`;
}

export function parseGeoJsonInput(raw: string): GeoBoundary | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = JSON.parse(trimmed);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("GeoJSON must be an object");
  }
  return parsed as GeoBoundary;
}
