import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { api, queryString } from "../services/api";
import { useWorkspace } from "../stores/workspace";
import { SearchableSelect, type SelectOption } from "./glass/SearchableSelect";

export type FilterOptionsResponse = {
  locations: SelectOption[];
  farms: SelectOption[];
  zones: SelectOption[];
  blocks: SelectOption[];
  cycles: SelectOption[];
  batches: SelectOption[];
  crops: SelectOption[];
  varieties: SelectOption[];
  stages: SelectOption[];
  countries: string[];
  provinces: string[];
  districts: string[];
  seasons: string[];
  years: string[];
};

const TARGET_OPTIONS: SelectOption[] = [
  { value: "first_harvest_kg", label: "First harvest weight (kg)" },
  { value: "second_harvest_kg", label: "Second harvest weight (kg)" },
  { value: "cumulative_kg", label: "Cumulative harvest weight (kg)" },
  { value: "harvest_start_dat", label: "Harvest start (DAT)" },
  { value: "yield_per_plant", label: "Yield per plant (kg)" },
  { value: "yield_per_hectare", label: "Yield per hectare (t)" },
  { value: "marketable_kg", label: "Marketable weight (kg)" },
];

const STATUS_OPTIONS: SelectOption[] = [
  { value: "active", label: "Active" },
  { value: "planned", label: "Planned" },
  { value: "planted", label: "Planted" },
  { value: "growing", label: "Growing" },
  { value: "harvesting", label: "Harvesting" },
  { value: "completed", label: "Completed" },
  { value: "fallow", label: "Fallow" },
  { value: "maintenance", label: "Maintenance" },
  { value: "inactive", label: "Inactive" },
  { value: "cancelled", label: "Cancelled" },
  { value: "archived", label: "Archived" },
];

export function GlobalFilters({ onClose }: { onClose: () => void }) {
  const { filters, filter, clear } = useWorkspace();
  const options = useQuery({
    queryKey: ["filters-options", filters],
    queryFn: ({ signal }) =>
      api<FilterOptionsResponse>("/filters/options" + queryString(filters), {
        signal,
      }),
    staleTime: 10_000,
  });

  const data = options.data;
  const activeCount = Object.values(filters).filter(Boolean).length;

  return (
    <section
      id="workspace-filters"
      className="glass panel filters-panel"
      aria-labelledby="workspace-filters-title"
    >
      <div className="panel-heading">
        <div>
          <h2 id="workspace-filters-title">Global filters</h2>
          <p>
            Cascading workspace scope across farms, field monitoring, and
            analytics{activeCount > 0 ? ` · ${activeCount} active` : ""}.
          </p>
        </div>
        <div className="filter-actions">
          <button
            type="button"
            className="button secondary"
            onClick={clear}
            disabled={!activeCount}
          >
            Clear filters
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Close filters"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>
      </div>

      {options.isError && (
        <p className="field-hint error-text" role="alert">
          Could not refresh filter options. Try again shortly.
        </p>
      )}

      <div className="form-grid filter-grid">
        <div className="field-group">
          <label htmlFor="gf-location">Location</label>
          <SearchableSelect
            id="gf-location"
            label="Location"
            allLabel="All locations"
            options={data?.locations ?? []}
            value={filters.location_id ?? ""}
            onChange={(value) => filter("location_id", value)}
            loading={options.isPending}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-farm">Farm</label>
          <SearchableSelect
            id="gf-farm"
            label="Farm"
            allLabel="All farms"
            options={data?.farms ?? []}
            value={filters.farm_id ?? ""}
            onChange={(value) => filter("farm_id", value)}
            loading={options.isPending}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-zone">Zone</label>
          <SearchableSelect
            id="gf-zone"
            label="Zone"
            allLabel="All zones"
            options={data?.zones ?? []}
            value={filters.zone_id ?? ""}
            onChange={(value) => filter("zone_id", value)}
            disabled={!filters.farm_id}
            helperText={!filters.farm_id ? "Select a farm first" : undefined}
            loading={options.isPending}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-block">Block</label>
          <SearchableSelect
            id="gf-block"
            label="Block"
            allLabel="All blocks"
            options={data?.blocks ?? []}
            value={filters.block_id ?? ""}
            onChange={(value) => filter("block_id", value)}
            disabled={!filters.zone_id}
            helperText={!filters.zone_id ? "Select a zone first" : undefined}
            loading={options.isPending}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-cycle">Production cycle</label>
          <SearchableSelect
            id="gf-cycle"
            label="Production cycle"
            allLabel="All cycles"
            options={data?.cycles ?? []}
            value={filters.cycle_id ?? ""}
            onChange={(value) => filter("cycle_id", value)}
            disabled={!filters.farm_id}
            helperText={!filters.farm_id ? "Select a farm first" : undefined}
            loading={options.isPending}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-batch">Planting batch</label>
          <SearchableSelect
            id="gf-batch"
            label="Planting batch"
            allLabel="All batches"
            options={data?.batches ?? []}
            value={filters.batch_id ?? ""}
            onChange={(value) => filter("batch_id", value)}
            disabled={!filters.block_id && !filters.cycle_id}
            helperText={
              !filters.block_id && !filters.cycle_id
                ? "Select a block or cycle"
                : undefined
            }
            loading={options.isPending}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-crop">Crop</label>
          <SearchableSelect
            id="gf-crop"
            label="Crop"
            allLabel="All crops"
            options={data?.crops ?? []}
            value={filters.crop_id ?? ""}
            onChange={(value) => filter("crop_id", value)}
            loading={options.isPending}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-variety">Variety</label>
          <SearchableSelect
            id="gf-variety"
            label="Variety"
            allLabel="All varieties"
            options={data?.varieties ?? []}
            value={filters.variety_id ?? ""}
            onChange={(value) => filter("variety_id", value)}
            disabled={!filters.crop_id}
            helperText={!filters.crop_id ? "Select a crop first" : undefined}
            loading={options.isPending}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-stage">Growth stage</label>
          <SearchableSelect
            id="gf-stage"
            label="Growth stage"
            allLabel="All stages"
            options={data?.stages ?? []}
            value={filters.stage_id ?? ""}
            onChange={(value) => filter("stage_id", value)}
            disabled={!filters.variety_id}
            helperText={
              !filters.variety_id ? "Select a variety first" : undefined
            }
            loading={options.isPending}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-province">Province</label>
          <SearchableSelect
            id="gf-province"
            label="Province"
            allLabel="All provinces"
            options={(data?.provinces ?? []).map((p) => ({
              value: p,
              label: p,
            }))}
            value={filters.province ?? ""}
            onChange={(value) => filter("province", value)}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-district">District</label>
          <SearchableSelect
            id="gf-district"
            label="District"
            allLabel="All districts"
            options={(data?.districts ?? []).map((d) => ({
              value: d,
              label: d,
            }))}
            value={filters.district ?? ""}
            onChange={(value) => filter("district", value)}
            disabled={!filters.province}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-status">Status</label>
          <SearchableSelect
            id="gf-status"
            label="Status"
            allLabel="Active & operational"
            options={STATUS_OPTIONS}
            value={filters.status ?? ""}
            onChange={(value) => filter("status", value)}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-season">Season</label>
          <SearchableSelect
            id="gf-season"
            label="Season"
            allLabel="All seasons"
            options={(data?.seasons ?? []).map((s) => ({
              value: s,
              label: s,
            }))}
            value={filters.season ?? ""}
            onChange={(value) => filter("season", value)}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-year">Production year</label>
          <SearchableSelect
            id="gf-year"
            label="Production year"
            allLabel="All years"
            options={(data?.years ?? []).map((y) => ({ value: y, label: y }))}
            value={filters.year ?? ""}
            onChange={(value) => filter("year", value)}
          />
        </div>

        <div className="field-group">
          <label htmlFor="gf-target">Prediction target</label>
          <SearchableSelect
            id="gf-target"
            label="Prediction target"
            allLabel="All targets"
            options={TARGET_OPTIONS}
            value={filters.target ?? ""}
            onChange={(value) => filter("target", value)}
          />
        </div>

        <label>
          Start date
          <input
            type="date"
            value={filters.date_start ?? ""}
            onChange={(event) => filter("date_start", event.target.value)}
          />
        </label>

        <label>
          End date
          <input
            type="date"
            value={filters.date_end ?? ""}
            onChange={(event) => filter("date_end", event.target.value)}
          />
        </label>

        <label>
          Planting date
          <input
            type="date"
            value={filters.planted_on ?? ""}
            onChange={(event) => filter("planted_on", event.target.value)}
          />
        </label>
      </div>
    </section>
  );
}
