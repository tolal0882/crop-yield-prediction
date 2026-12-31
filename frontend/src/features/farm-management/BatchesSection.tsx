import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Archive,
  ArrowUpRight,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  api,
  post,
  queryString,
  type RecordRow,
  type User,
} from "../../services/api";
import { useNavCrumbs, useWorkspace } from "../../stores/workspace";
import { Empty, ErrorMessage, Loading } from "../../components/glass/Feedback";
import { LiquidModal } from "../../components/glass/LiquidModal";
import { SearchableSelect } from "../../components/glass/SearchableSelect";
import { StatusBadge } from "../../components/glass/StatusBadge";
import {
  BATCH_STATUS_OPTIONS,
  fmtNum,
  invalidateFarmData,
  type BatchRecord,
  type BlockRecord,
  type CycleRecord,
  type FarmRecord,
  type ZoneRecord,
} from "./types";

const PAGE_SIZE = 20;

type BatchDetail = BatchRecord & {
  stages: { id: number; sequence: number; name: string }[];
  observations: RecordRow[];
  quality_records: RecordRow[];
  weather: RecordRow[];
  soil: RecordRow[];
  harvests: RecordRow[];
  predictions: RecordRow[];
};

function calcDays(isoDate: string): number | null {
  if (!isoDate) return null;
  const start = new Date(isoDate + "T00:00:00Z").getTime();
  if (Number.isNaN(start)) return null;
  const today = new Date();
  const utcToday = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  return Math.floor((utcToday - start) / 86_400_000);
}

export function BatchesSection({ user }: { user: User }) {
  const filters = useWorkspace((state) => state.filters);
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [viewStatus, setViewStatus] = useState<"active" | "all" | "archived">(
    "active",
  );
  useNavCrumbs(
    viewStatus === "active"
      ? []
      : [viewStatus === "archived" ? "Archived" : "All"],
  );
  const [offset, setOffset] = useState(0);
  const [modalBatch, setModalBatch] = useState<BatchRecord | "new" | null>(
    null,
  );
  const [detailId, setDetailId] = useState<number | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => setOffset(0), [filters, search, viewStatus]);

  const params = {
    ...filters,
    ...(search.trim() ? { q: search.trim() } : {}),
    ...(viewStatus === "archived"
      ? { include_archived: "true" }
      : viewStatus === "all"
        ? { include_archived: "true" }
        : {}),
    limit: String(PAGE_SIZE),
    offset: String(offset),
  };

  const query = useQuery({
    queryKey: ["fm-batches", params],
    queryFn: () => api<BatchRecord[]>("/batches" + queryString(params)),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, restore }: { id: number; restore: boolean }) =>
      post(`/batches/${id}/${restore ? "restore" : "archive"}`),
    onSuccess: (_d, vars) => {
      invalidateFarmData(client);
      setToast(
        vars.restore
          ? "Planting batch restored."
          : "Planting batch archived. Linked observations and harvests preserved.",
      );
    },
  });

  const canEdit = user.permissions.includes("farm");
  const rows = (query.data ?? []).filter((r) =>
    viewStatus === "archived" ? r.archived_at !== null : true,
  );

  return (
    <div className="fm-section">
      <div className="page-heading">
        <div>
          <h2>Planting batches</h2>
          <p>
            Track crop plantings over time inside permanent blocks with live
            DAP/DAT and overlap validation.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            className="button"
            onClick={() => setModalBatch("new")}
          >
            <Plus size={16} /> Add Planting Batch
          </button>
        )}
      </div>

      <section className="glass panel">
        <div className="fm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search batch code or notes…"
              aria-label="Search planting batches"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div
            className="fm-segmented"
            role="group"
            aria-label="Batch archive view"
          >
            {(["active", "all", "archived"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={viewStatus === tab ? "is-active" : ""}
                onClick={() => setViewStatus(tab)}
              >
                {tab[0].toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
        {archiveMutation.isError && (
          <ErrorMessage error={archiveMutation.error} />
        )}

        {query.isPending ? (
          <Loading />
        ) : query.isError ? (
          <ErrorMessage error={query.error} />
        ) : rows.length === 0 ? (
          <Empty title="No planting batches found">
            Register a planned batch for pre-season forecasting, or an active
            batch once planted.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Batch Code</th>
                  <th>Block · Zone</th>
                  <th>Crop / Variety</th>
                  <th>Production Cycle</th>
                  <th>Planting / Transplant</th>
                  <th>DAP / DAT</th>
                  <th>Area (ha)</th>
                  <th>Population</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((batch) => (
                  <tr key={batch.id}>
                    <td>
                      <strong>{batch.code}</strong>
                    </td>
                    <td title={batch.farm_name}>
                      {batch.block_name} · {batch.zone_name}
                    </td>
                    <td>
                      {batch.crop_name} · {batch.variety_name}
                    </td>
                    <td>{batch.cycle_name}</td>
                    <td>
                      {batch.planted_on ||
                        `Plan: ${batch.planned_planting_date ?? "—"}`}
                      {batch.transplanted_on
                        ? ` / T: ${batch.transplanted_on}`
                        : ""}
                    </td>
                    <td>
                      {batch.dap !== null ? `${batch.dap}d` : "—"} /{" "}
                      {batch.dat !== null ? `${batch.dat}d` : "—"}
                    </td>
                    <td>{fmtNum(batch.planted_area_ha)}</td>
                    <td>{fmtNum(batch.plant_count)}</td>
                    <td>
                      <StatusBadge
                        status={batch.archived_at ? "archived" : batch.status}
                      />
                    </td>
                    <td className="row-actions">
                      <button
                        type="button"
                        className="button secondary btn-sm"
                        onClick={() => setDetailId(batch.id)}
                      >
                        <Eye size={14} /> View
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            onClick={() => setModalBatch(batch)}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            onClick={() =>
                              archiveMutation.mutate({
                                id: batch.id,
                                restore: Boolean(batch.archived_at),
                              })
                            }
                          >
                            {batch.archived_at ? (
                              <>
                                <RotateCcw size={14} /> Restore
                              </>
                            ) : (
                              <>
                                <Archive size={14} /> Archive
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="pagination">
          <button
            type="button"
            className="button secondary"
            disabled={!offset}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            Previous
          </button>
          <span>Page {Math.floor(offset / PAGE_SIZE) + 1}</span>
          <button
            type="button"
            className="button secondary"
            disabled={rows.length < PAGE_SIZE}
            onClick={() => setOffset(offset + PAGE_SIZE)}
          >
            Next
          </button>
        </div>
      </section>

      {modalBatch && (
        <BatchFormModal
          existing={modalBatch === "new" ? undefined : modalBatch}
          defaults={{
            farmId: filters.farm_id ?? "",
            zoneId: filters.zone_id ?? "",
            blockId: filters.block_id ?? "",
            cycleId: filters.cycle_id ?? "",
            cropId: filters.crop_id ?? "",
            varietyId: filters.variety_id ?? "",
          }}
          onClose={() => setModalBatch(null)}
          onSaved={(msg) => {
            setToast(msg);
            setModalBatch(null);
          }}
        />
      )}

      {detailId !== null && (
        <BatchDetailModal
          batchId={detailId}
          onClose={() => setDetailId(null)}
        />
      )}
    </div>
  );
}

function BatchFormModal({
  existing,
  defaults,
  onClose,
  onSaved,
}: {
  existing?: BatchRecord;
  defaults: {
    farmId: string;
    zoneId: string;
    blockId: string;
    cycleId: string;
    cropId: string;
    varietyId: string;
  };
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const client = useQueryClient();
  const [farmId, setFarmId] = useState(
    existing ? String(existing.farm_id) : defaults.farmId,
  );
  const [zoneId, setZoneId] = useState(
    existing?.zone_id ? String(existing.zone_id) : defaults.zoneId,
  );
  const [blockId, setBlockId] = useState(
    existing ? String(existing.block_id) : defaults.blockId,
  );
  const [cycleId, setCycleId] = useState(
    existing ? String(existing.cycle_id) : defaults.cycleId,
  );
  const [cropId, setCropId] = useState(
    existing?.crop_id ? String(existing.crop_id) : defaults.cropId,
  );
  const [varietyId, setVarietyId] = useState(
    existing ? String(existing.variety_id) : defaults.varietyId,
  );
  const [code, setCode] = useState(existing?.code ?? "");
  const [plannedDate, setPlannedDate] = useState(
    existing?.planned_planting_date ?? "",
  );
  const [plantedOn, setPlantedOn] = useState(existing?.planted_on ?? "");
  const [transplantedOn, setTransplantedOn] = useState(
    existing?.transplanted_on ?? "",
  );
  const [areaHa, setAreaHa] = useState(
    existing?.planted_area_ha != null ? String(existing.planted_area_ha) : "",
  );
  const [population, setPopulation] = useState(
    existing?.plant_count != null ? String(existing.plant_count) : "",
  );
  const [expectedHarvest, setExpectedHarvest] = useState(
    existing?.expected_harvest_date ?? "",
  );
  const [completedOn, setCompletedOn] = useState(existing?.completed_on ?? "");
  const [status, setStatus] = useState(existing?.status ?? "planned");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [dirty, setDirty] = useState(false);
  const [localError, setLocalError] = useState("");

  const farms = useQuery({
    queryKey: ["fm-farms", { limit: "500" }],
    queryFn: () => api<FarmRecord[]>("/farms?limit=500"),
  });
  const zones = useQuery({
    queryKey: ["fm-zones", { farm_id: farmId, limit: "500" }],
    queryFn: () => api<ZoneRecord[]>(`/zones?farm_id=${farmId}&limit=500`),
    enabled: Boolean(farmId),
  });
  const blocks = useQuery({
    queryKey: ["fm-blocks", { zone_id: zoneId, limit: "500" }],
    queryFn: () => api<BlockRecord[]>(`/blocks?zone_id=${zoneId}&limit=500`),
    enabled: Boolean(zoneId),
  });
  const cycles = useQuery({
    queryKey: ["fm-cycles", { farm_id: farmId, limit: "500" }],
    queryFn: () => api<CycleRecord[]>(`/cycles?farm_id=${farmId}&limit=500`),
    enabled: Boolean(farmId),
  });
  const crops = useQuery({
    queryKey: ["options", "crops"],
    queryFn: () => api<RecordRow[]>("/crops?limit=500"),
  });
  const varieties = useQuery({
    queryKey: ["options", "varieties", cropId],
    queryFn: () => api<RecordRow[]>(`/varieties?crop_id=${cropId}&limit=500`),
    enabled: Boolean(cropId),
  });
  const stages = useQuery({
    queryKey: ["options", "stages", varietyId],
    queryFn: () =>
      api<RecordRow[]>(`/stages?variety_id=${varietyId}&limit=100`),
    enabled: Boolean(varietyId),
  });

  const selectedBlock = blocks.data?.find((b) => String(b.id) === blockId);
  const previewDap = calcDays(plantedOn);
  const previewDat = calcDays(transplantedOn);

  const save = useMutation({
    mutationFn: async () => {
      setLocalError("");
      if (!farmId || !zoneId || !blockId)
        throw new Error("Select farm, zone, and block.");
      if (!cycleId) throw new Error("Select a production cycle.");
      if (!varietyId) throw new Error("Select a crop and variety.");
      if (!code.trim()) throw new Error("Batch code is required.");
      if (!plannedDate && !plantedOn) {
        throw new Error(
          "Provide a planned planting date (for pre-season) or an actual planting date.",
        );
      }
      return api(existing ? `/batches/${existing.id}` : "/batches", {
        method: existing ? "PUT" : "POST",
        body: JSON.stringify({
          farm_id: Number(farmId),
          block_id: Number(blockId),
          cycle_id: Number(cycleId),
          variety_id: Number(varietyId),
          code: code.trim(),
          planned_planting_date: plannedDate || null,
          planted_on: plantedOn || null,
          transplanted_on: transplantedOn || null,
          planted_area_ha: areaHa.trim() ? Number(areaHa) : null,
          plant_count: population.trim() ? Number(population) : null,
          expected_harvest_date: expectedHarvest || null,
          completed_on: completedOn || null,
          status,
          notes: notes.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      invalidateFarmData(client);
      onSaved(
        existing ? "Planting batch updated." : "Planting batch registered.",
      );
    },
    onError: (err) =>
      setLocalError(
        err instanceof Error ? err.message : "Could not save planting batch.",
      ),
  });

  const mark =
    <T,>(setter: (v: T) => void) =>
    (v: T) => {
      setDirty(true);
      setter(v);
    };

  return (
    <LiquidModal
      open
      size="xl"
      title={existing ? `Edit batch: ${existing.code}` : "Add Planting Batch"}
      subtitle="Dependent selectors enforce farm, block, cycle, and crop variety integrity."
      dirty={dirty}
      onClose={onClose}
    >
      <form
        className="fm-form"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="form-grid">
          <div className="field-group">
            <label htmlFor="batch-farm">Farm *</label>
            <SearchableSelect
              id="batch-farm"
              label="Farm"
              required
              disabled={Boolean(existing)}
              options={(farms.data ?? []).map((f) => ({
                value: String(f.id),
                label: f.name,
                sublabel: f.code || "",
              }))}
              value={farmId}
              onChange={(val) => {
                setDirty(true);
                setFarmId(val);
                setZoneId("");
                setBlockId("");
                setCycleId("");
              }}
            />
          </div>
          <div className="field-group">
            <label htmlFor="batch-zone">Zone *</label>
            <SearchableSelect
              id="batch-zone"
              label="Zone"
              required
              disabled={!farmId}
              helperText={!farmId ? "Select a farm first" : undefined}
              options={(zones.data ?? []).map((z) => ({
                value: String(z.id),
                label: z.name,
                sublabel: z.code || "",
              }))}
              value={zoneId}
              onChange={(val) => {
                setDirty(true);
                setZoneId(val);
                setBlockId("");
              }}
            />
          </div>
          <div className="field-group">
            <label htmlFor="batch-block">Block *</label>
            <SearchableSelect
              id="batch-block"
              label="Block"
              required
              disabled={!zoneId}
              helperText={
                selectedBlock?.area_ha
                  ? `Block capacity: ${selectedBlock.area_ha} ha`
                  : !zoneId
                    ? "Select a zone first"
                    : undefined
              }
              options={(blocks.data ?? []).map((b) => ({
                value: String(b.id),
                label: b.name,
                sublabel: b.area_ha ? `${b.area_ha} ha` : "",
              }))}
              value={blockId}
              onChange={mark(setBlockId)}
            />
          </div>
          <div className="field-group">
            <label htmlFor="batch-cycle">Production cycle *</label>
            <SearchableSelect
              id="batch-cycle"
              label="Production cycle"
              required
              disabled={!farmId}
              helperText={!farmId ? "Select a farm first" : undefined}
              options={(cycles.data ?? []).map((c) => ({
                value: String(c.id),
                label: c.name,
                sublabel: `${c.season} · ${c.year}`,
              }))}
              value={cycleId}
              onChange={mark(setCycleId)}
            />
          </div>
          <div className="field-group">
            <label htmlFor="batch-crop">Crop *</label>
            <SearchableSelect
              id="batch-crop"
              label="Crop"
              required
              options={(crops.data ?? []).map((c) => ({
                value: String(c.id),
                label: String(c.name),
              }))}
              value={cropId}
              onChange={(val) => {
                setDirty(true);
                setCropId(val);
                setVarietyId("");
              }}
            />
          </div>
          <div className="field-group">
            <label htmlFor="batch-variety">Crop variety *</label>
            <SearchableSelect
              id="batch-variety"
              label="Crop variety"
              required
              disabled={!cropId}
              helperText={!cropId ? "Select a crop first" : undefined}
              options={(varieties.data ?? []).map((v) => ({
                value: String(v.id),
                label: String(v.name),
              }))}
              value={varietyId}
              onChange={mark(setVarietyId)}
            />
          </div>
          <label>
            Batch code *
            <input
              required
              value={code}
              onChange={(e) => mark(setCode)(e.target.value)}
              placeholder="e.g., B11-2026-A"
            />
          </label>
          <label>
            Planting status *
            <select
              value={status}
              onChange={(e) => mark(setStatus)(e.target.value)}
            >
              {BATCH_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Planted area <small>(ha)</small>
            <input
              type="number"
              step="any"
              min="0.0001"
              value={areaHa}
              onChange={(e) => mark(setAreaHa)(e.target.value)}
              placeholder="e.g., 0.25"
            />
          </label>
          <label>
            Planned planting date
            <input
              type="date"
              value={plannedDate}
              onChange={(e) => mark(setPlannedDate)(e.target.value)}
            />
          </label>
          <label>
            Actual planting date
            <input
              type="date"
              value={plantedOn}
              onChange={(e) => mark(setPlantedOn)(e.target.value)}
            />
          </label>
          <label>
            Transplanting date
            <input
              type="date"
              value={transplantedOn}
              onChange={(e) => mark(setTransplantedOn)(e.target.value)}
            />
          </label>
          <label>
            Plant population
            <input
              type="number"
              min="1"
              step="1"
              value={population}
              onChange={(e) => mark(setPopulation)(e.target.value)}
              placeholder="e.g., 1200"
            />
          </label>
          <label>
            Expected harvest date
            <input
              type="date"
              value={expectedHarvest}
              onChange={(e) => mark(setExpectedHarvest)(e.target.value)}
            />
          </label>
          <label>
            Actual completion date
            <input
              type="date"
              value={completedOn}
              onChange={(e) => mark(setCompletedOn)(e.target.value)}
            />
          </label>
        </div>

        {(previewDap !== null ||
          previewDat !== null ||
          (stages.data?.length ?? 0) > 0) && (
          <div className="fm-info-bar">
            {previewDap !== null && (
              <span>
                <strong>DAP:</strong> {previewDap} days
              </span>
            )}
            {previewDat !== null && (
              <span>
                <strong>DAT:</strong> {previewDat} days
              </span>
            )}
            {stages.data && stages.data.length > 0 && (
              <span>
                <strong>Configured growth stages:</strong> {stages.data.length}
              </span>
            )}
          </div>
        )}

        <label>
          Notes
          <textarea
            value={notes}
            onChange={(e) => mark(setNotes)(e.target.value)}
            placeholder="Seed lot, nursery notes, spacing, or mulching details…"
          />
        </label>
        {localError && <ErrorMessage error={new Error(localError)} />}
        <div className="actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button" disabled={save.isPending}>
            {save.isPending
              ? "Saving…"
              : existing
                ? "Save changes"
                : "Register batch"}
          </button>
        </div>
      </form>
    </LiquidModal>
  );
}

function BatchDetailModal({
  batchId,
  onClose,
}: {
  batchId: number;
  onClose: () => void;
}) {
  const { setFilters } = useWorkspace();
  const detail = useQuery({
    queryKey: ["fm-detail", "batch", batchId],
    queryFn: () => api<BatchDetail>(`/batches/${batchId}`),
  });

  function focusBatchScope() {
    if (!detail.data) return;
    setFilters({
      farm_id: String(detail.data.farm_id),
      zone_id: detail.data.zone_id ? String(detail.data.zone_id) : "",
      block_id: String(detail.data.block_id),
      cycle_id: String(detail.data.cycle_id),
      batch_id: String(detail.data.id),
      crop_id: detail.data.crop_id ? String(detail.data.crop_id) : "",
      variety_id: String(detail.data.variety_id),
    });
  }

  return (
    <LiquidModal
      open
      size="xl"
      title={detail.data?.code ?? "Planting batch"}
      subtitle={
        detail.data
          ? `${detail.data.crop_name} · ${detail.data.variety_name} — ${detail.data.block_name} (${detail.data.zone_name})`
          : ""
      }
      onClose={onClose}
    >
      {detail.isPending ? (
        <Loading />
      ) : detail.isError ? (
        <ErrorMessage error={detail.error} />
      ) : (
        <div className="fm-detail">
          <div className="fm-stat-strip">
            <div className="fm-mini-stat">
              <span>Status</span>
              <StatusBadge status={detail.data.status} />
            </div>
            <div className="fm-mini-stat">
              <span>DAP</span>
              <strong>
                {detail.data.dap !== null ? `${detail.data.dap}d` : "—"}
              </strong>
            </div>
            <div className="fm-mini-stat">
              <span>DAT</span>
              <strong>
                {detail.data.dat !== null ? `${detail.data.dat}d` : "—"}
              </strong>
            </div>
            <div className="fm-mini-stat">
              <span>Area</span>
              <strong>{fmtNum(detail.data.planted_area_ha, " ha")}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Population</span>
              <strong>{fmtNum(detail.data.plant_count)}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Forecast Mode</span>
              <strong>
                {detail.data.in_season_ready
                  ? "In & Pre"
                  : detail.data.pre_season_ready
                    ? "Pre-season"
                    : "Pending"}
              </strong>
            </div>
          </div>

          <div className="fm-links-row">
            <Link
              to="/field-monitoring#observations"
              className="button secondary btn-sm"
              onClick={focusBatchScope}
            >
              Open Field Monitoring <ArrowUpRight size={14} />
            </Link>
            <Link
              to="/predictions"
              className="button secondary btn-sm"
              onClick={focusBatchScope}
            >
              Open AI Predictions <ArrowUpRight size={14} />
            </Link>
            <Link
              to="/decision-support#harvest-planning"
              className="button secondary btn-sm"
              onClick={focusBatchScope}
            >
              Harvest Records <ArrowUpRight size={14} />
            </Link>
          </div>

          {detail.data.stages.length > 0 && (
            <section className="fm-subpanel">
              <h3>Configured growth stages ({detail.data.stages.length})</h3>
              <div className="fm-stage-pills">
                {detail.data.stages.map((st) => (
                  <span key={st.id} className="status-badge tone-green">
                    {st.sequence}. {st.name}
                  </span>
                ))}
              </div>
            </section>
          )}

          <div className="fm-detail-cols">
            <section className="fm-subpanel">
              <h3>Observations ({detail.data.observations.length})</h3>
              <p className="muted">
                {detail.data.observations.length
                  ? `Latest: ${String(detail.data.observations[0].observed_on)}`
                  : "No observations yet."}
              </p>
            </section>
            <section className="fm-subpanel">
              <h3>QA/QC ({detail.data.quality_records.length})</h3>
              <p className="muted">
                {detail.data.quality_records.length
                  ? `Latest: ${String(detail.data.quality_records[0].observed_on)}`
                  : "No QA/QC records yet."}
              </p>
            </section>
            <section className="fm-subpanel">
              <h3>Weather & Soil</h3>
              <p className="muted">
                {detail.data.weather.length} weather · {detail.data.soil.length}{" "}
                soil records
              </p>
            </section>
            <section className="fm-subpanel">
              <h3>Harvests & Predictions</h3>
              <p className="muted">
                {detail.data.harvests.length} harvests ·{" "}
                {detail.data.predictions.length} forecasts
              </p>
            </section>
          </div>
        </div>
      )}
    </LiquidModal>
  );
}
