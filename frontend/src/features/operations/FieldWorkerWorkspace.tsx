import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudRain, Leaf, Plus, Search, Sprout } from "lucide-react";
import { api, post, type RecordRow, type User } from "../../services/api";
import { Empty, ErrorMessage, Loading } from "../../components/glass/Feedback";
import { StatusBadge } from "../../components/glass/StatusBadge";
import {
  AdminKpiCard,
  AdminPageHeader,
  AdminSegmented,
  formatShortDate,
} from "../admin/AdminPrimitives";

type FarmOpt = { id: number; name: string };
type BatchOpt = {
  id: number;
  farm_id: number;
  code: string;
  block_name?: string;
  zone_name?: string;
  variety_id?: number;
};
type StageOpt = { id: number; name: string; sequence: number };

export function FieldWorkerWorkspace({ user }: { user: User }) {
  const client = useQueryClient();
  const [tab, setTab] = useState<"observations" | "weather" | "soil">(
    "observations",
  );
  const [farmId, setFarmId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [stageId, setStageId] = useState("");
  const [observedOn, setObservedOn] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [heightCm, setHeightCm] = useState("");
  const [canopyCm, setCanopyCm] = useState("");
  const [vigor, setVigor] = useState("");
  const [survivalPct, setSurvivalPct] = useState("");
  const [floweringPct, setFloweringPct] = useState("");
  const [notes, setNotes] = useState("");

  // Weather inputs
  const [minC, setMinC] = useState("");
  const [maxC, setMaxC] = useState("");
  const [rainMm, setRainMm] = useState("");
  const [humidityPct, setHumidityPct] = useState("");

  // Soil inputs
  const [soilPh, setSoilPh] = useState("");
  const [soilMoisture, setSoilMoisture] = useState("");
  const [soilEc, setSoilEc] = useState("");

  const [search, setSearch] = useState("");
  const [toast, setToast] = useState("");

  const farmsQuery = useQuery({
    queryKey: ["ops-farms"],
    queryFn: () => api<FarmOpt[]>("/farms?limit=200"),
  });
  const batchesQuery = useQuery({
    queryKey: ["ops-batches", farmId],
    queryFn: () =>
      api<BatchOpt[]>(
        `/batches?limit=300${farmId ? `&farm_id=${encodeURIComponent(farmId)}` : ""}`,
      ),
  });
  const stagesQuery = useQuery({
    queryKey: ["ops-stages"],
    queryFn: () => api<StageOpt[]>("/stages?limit=100"),
  });
  const obsQuery = useQuery({
    queryKey: ["ops-observations"],
    queryFn: () => api<RecordRow[]>("/observations?limit=100"),
  });
  const weatherQuery = useQuery({
    queryKey: ["ops-weather"],
    queryFn: () => api<RecordRow[]>("/weather?limit=60"),
  });
  const soilQuery = useQuery({
    queryKey: ["ops-soil"],
    queryFn: () => api<RecordRow[]>("/soil?limit=60"),
  });

  const canObserve =
    user.permissions.includes("observe") || user.permissions.includes("admin");

  const saveObs = useMutation({
    mutationFn: () => {
      const measurements: Record<string, unknown> = {};
      if (heightCm.trim()) measurements.plant_height_cm = Number(heightCm);
      if (canopyCm.trim()) measurements.canopy_diameter_cm = Number(canopyCm);
      if (vigor.trim()) measurements.vigor_score = Number(vigor);
      if (survivalPct.trim()) measurements.survival_pct = Number(survivalPct);
      if (floweringPct.trim())
        measurements.flowering_pct = Number(floweringPct);
      if (notes.trim()) measurements.notes = notes.trim();
      return post("/observations", {
        farm_id: Number(farmId),
        batch_id: Number(batchId),
        stage_id: stageId ? Number(stageId) : null,
        observed_on: observedOn,
        available_on: observedOn,
        source: `Field log (${user.name})`,
        measurements,
      });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["ops-observations"] });
      setHeightCm("");
      setCanopyCm("");
      setVigor("");
      setSurvivalPct("");
      setFloweringPct("");
      setNotes("");
      setToast("Field observation recorded.");
    },
  });

  const saveWeather = useMutation({
    mutationFn: () =>
      post("/weather", {
        farm_id: Number(farmId),
        batch_id: Number(batchId),
        observed_on: observedOn,
        available_on: observedOn,
        source: `Station log (${user.name})`,
        minimum_c: Number(minC),
        maximum_c: Number(maxC),
        rainfall_mm: rainMm.trim() ? Number(rainMm) : null,
        humidity_pct: humidityPct.trim() ? Number(humidityPct) : null,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["ops-weather"] });
      setMinC("");
      setMaxC("");
      setRainMm("");
      setHumidityPct("");
      setToast("Weather reading recorded.");
    },
  });

  const saveSoil = useMutation({
    mutationFn: () => {
      const measurements: Record<string, unknown> = {};
      if (soilPh.trim()) measurements.ph = Number(soilPh);
      if (soilMoisture.trim()) measurements.moisture_pct = Number(soilMoisture);
      if (soilEc.trim()) measurements.ec_ds_m = Number(soilEc);
      if (notes.trim()) measurements.notes = notes.trim();
      return post("/soil", {
        farm_id: Number(farmId),
        batch_id: Number(batchId),
        observed_on: observedOn,
        available_on: observedOn,
        source: `Soil check (${user.name})`,
        measurements,
      });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["ops-soil"] });
      setSoilPh("");
      setSoilMoisture("");
      setSoilEc("");
      setNotes("");
      setToast("Soil measurement recorded.");
    },
  });

  const batches = batchesQuery.data ?? [];
  const batchMap = useMemo(
    () => new Map(batches.map((b) => [b.id, b.code])),
    [batches],
  );
  const activeError = saveObs.error || saveWeather.error || saveSoil.error;

  const filteredObs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (obsQuery.data ?? []).filter((r) => {
      if (!q) return true;
      return JSON.stringify(r).toLowerCase().includes(q);
    });
  }, [obsQuery.data, search]);

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="FIELD OPERATIONS"
        title="Field Observations & Monitoring"
        description="Log plant vigor, canopy measurements, weather readings, and soil checks linked directly to planting batches."
      />

      <div className="adm-kpi-grid">
        <AdminKpiCard
          label="Field Observations"
          value={obsQuery.data?.length ?? 0}
          hint="Recent batch logs"
          icon={<Leaf size={16} />}
        />
        <AdminKpiCard
          label="Weather Days"
          value={weatherQuery.data?.length ?? 0}
          hint="Observed daily records"
          icon={<CloudRain size={16} />}
          tone="blue"
        />
        <AdminKpiCard
          label="Soil Records"
          value={soilQuery.data?.length ?? 0}
          hint="Moisture, pH & EC"
          icon={<Sprout size={16} />}
        />
        <AdminKpiCard
          label="Active Batches"
          value={batches.length}
          hint="Available for logging"
          icon={<Plus size={16} />}
        />
      </div>

      <AdminSegmented
        idPrefix="ops-field-tab"
        label="Field logging type"
        value={tab}
        onChange={setTab}
        options={[
          { value: "observations", label: "Plant Observations" },
          { value: "weather", label: "Weather Log" },
          { value: "soil", label: "Soil Conditions" },
        ]}
      />

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {activeError && <ErrorMessage error={activeError} />}

      {canObserve && (
        <section className="glass panel">
          <div className="panel-heading">
            <div>
              <h2>
                {tab === "observations"
                  ? "Record plant observation"
                  : tab === "weather"
                    ? "Record daily weather"
                    : "Record soil measurement"}
              </h2>
              <p>
                All timestamps are stored with cutoff-safe availability dates.
              </p>
            </div>
          </div>

          <form
            className="fm-form"
            onSubmit={(e) => {
              e.preventDefault();
              setToast("");
              if (tab === "observations") saveObs.mutate();
              else if (tab === "weather") saveWeather.mutate();
              else saveSoil.mutate();
            }}
          >
            <div className="form-grid">
              <label>
                Farm *
                <select
                  required
                  value={farmId}
                  onChange={(e) => {
                    setFarmId(e.target.value);
                    setBatchId("");
                  }}
                >
                  <option value="">Select farm…</option>
                  {(farmsQuery.data ?? []).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Planting batch *
                <select
                  required
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                >
                  <option value="">Select batch…</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code}
                      {b.zone_name ? ` · ${b.zone_name}` : ""}
                      {b.block_name ? ` / ${b.block_name}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Observation date *
                <input
                  type="date"
                  required
                  value={observedOn}
                  onChange={(e) => setObservedOn(e.target.value)}
                />
              </label>

              {tab === "observations" && (
                <>
                  <label>
                    Growth stage
                    <select
                      value={stageId}
                      onChange={(e) => setStageId(e.target.value)}
                    >
                      <option value="">Optional stage…</option>
                      {(stagesQuery.data ?? []).map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.sequence}. {st.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Plant height (cm)
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      placeholder="e.g., 42.5"
                    />
                  </label>
                  <label>
                    Canopy diameter (cm)
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={canopyCm}
                      onChange={(e) => setCanopyCm(e.target.value)}
                      placeholder="e.g., 38.0"
                    />
                  </label>
                  <label>
                    Vigor score (1–5)
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      max="5"
                      value={vigor}
                      onChange={(e) => setVigor(e.target.value)}
                      placeholder="4.5"
                    />
                  </label>
                  <label>
                    Survival (%)
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={survivalPct}
                      onChange={(e) => setSurvivalPct(e.target.value)}
                      placeholder="96"
                    />
                  </label>
                  <label>
                    Flowering (%)
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={floweringPct}
                      onChange={(e) => setFloweringPct(e.target.value)}
                      placeholder="75"
                    />
                  </label>
                </>
              )}

              {tab === "weather" && (
                <>
                  <label>
                    Min temperature (°C) *
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={minC}
                      onChange={(e) => setMinC(e.target.value)}
                      placeholder="24.2"
                    />
                  </label>
                  <label>
                    Max temperature (°C) *
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={maxC}
                      onChange={(e) => setMaxC(e.target.value)}
                      placeholder="32.8"
                    />
                  </label>
                  <label>
                    Rainfall (mm)
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={rainMm}
                      onChange={(e) => setRainMm(e.target.value)}
                      placeholder="4.5"
                    />
                  </label>
                  <label>
                    Humidity (%)
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={humidityPct}
                      onChange={(e) => setHumidityPct(e.target.value)}
                      placeholder="82"
                    />
                  </label>
                </>
              )}

              {tab === "soil" && (
                <>
                  <label>
                    Soil pH
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="14"
                      value={soilPh}
                      onChange={(e) => setSoilPh(e.target.value)}
                      placeholder="6.4"
                    />
                  </label>
                  <label>
                    Moisture (%)
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={soilMoisture}
                      onChange={(e) => setSoilMoisture(e.target.value)}
                      placeholder="34"
                    />
                  </label>
                  <label>
                    EC (dS/m)
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={soilEc}
                      onChange={(e) => setSoilEc(e.target.value)}
                      placeholder="1.2"
                    />
                  </label>
                </>
              )}
            </div>

            {tab !== "weather" && (
              <label>
                Field notes
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Pest pressure, irrigation checks, or canopy uniformity notes…"
                />
              </label>
            )}

            <div className="actions">
              <button
                type="submit"
                className="button"
                disabled={
                  saveObs.isPending ||
                  saveWeather.isPending ||
                  saveSoil.isPending
                }
              >
                <Plus size={15} /> Save entry
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="glass panel">
        <div className="fm-toolbar adm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search recent observations…"
              aria-label="Search field observations"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        {obsQuery.isPending ? (
          <Loading />
        ) : filteredObs.length === 0 ? (
          <Empty title="No field observations recorded yet">
            Use the form above to log plant height, canopy, vigor, and stage
            observations.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Batch</th>
                  <th>Measurements</th>
                  <th>Source</th>
                  <th>Recorded</th>
                </tr>
              </thead>
              <tbody>
                {filteredObs.slice(0, 40).map((row) => (
                  <tr key={row.id}>
                    <td>{String(row.observed_on ?? "—")}</td>
                    <td>
                      <strong>
                        {batchMap.get(Number(row.batch_id)) ??
                          `Batch #${row.batch_id}`}
                      </strong>
                    </td>
                    <td>
                      <StatusBadge
                        status={Object.entries(
                          (row.measurements as Record<string, unknown>) ?? {},
                        )
                          .slice(0, 3)
                          .map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`)
                          .join(" · ")}
                      />
                    </td>
                    <td>{String(row.source ?? "—")}</td>
                    <td>{formatShortDate(String(row.created_at ?? ""))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
