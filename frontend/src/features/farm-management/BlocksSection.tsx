import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Eye, Pencil, Plus, RotateCcw, Search } from "lucide-react";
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
  fmtNum,
  invalidateFarmData,
  OPERATIONAL_STATUS_OPTIONS,
  parseGeoJsonInput,
  type BatchRecord,
  type BlockRecord,
  type FarmRecord,
  type ZoneRecord,
} from "./types";

const PAGE_SIZE = 20;

type BlockDetail = BlockRecord & {
  batches: BatchRecord[];
  observations: RecordRow[];
  quality_records: RecordRow[];
  harvests: RecordRow[];
  predictions: RecordRow[];
};

export function BlocksSection({ user }: { user: User }) {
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
  const [modalBlock, setModalBlock] = useState<BlockRecord | "new" | null>(
    null,
  );
  const [detailId, setDetailId] = useState<number | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => setOffset(0), [filters, search, viewStatus]);

  const params = {
    ...filters,
    ...(search.trim() ? { q: search.trim() } : {}),
    ...(viewStatus === "archived"
      ? { status: "archived", include_archived: "true" }
      : viewStatus === "all"
        ? { include_archived: "true" }
        : {}),
    limit: String(PAGE_SIZE),
    offset: String(offset),
  };

  const query = useQuery({
    queryKey: ["fm-blocks", params],
    queryFn: () => api<BlockRecord[]>("/blocks" + queryString(params)),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, restore }: { id: number; restore: boolean }) =>
      post(`/blocks/${id}/${restore ? "restore" : "archive"}`),
    onSuccess: (_d, vars) => {
      invalidateFarmData(client);
      setToast(
        vars.restore
          ? "Block restored."
          : "Block archived. Historical batches and harvests preserved.",
      );
    },
  });

  const canEdit = user.permissions.includes("farm");
  const rows = query.data ?? [];

  return (
    <div className="fm-section">
      <div className="page-heading">
        <div>
          <h2>Blocks</h2>
          <p>
            Permanent physical cultivation plots. When replanting a new crop,
            create a <strong>Planting Batch</strong> instead of adding a new
            block.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            className="button"
            onClick={() => setModalBlock("new")}
          >
            <Plus size={16} /> Add Block
          </button>
        )}
      </div>

      <section className="glass panel">
        <div className="fm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search block code or name…"
              aria-label="Search blocks"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div
            className="fm-segmented"
            role="group"
            aria-label="Block status view"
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
          <Empty title="No blocks found">
            Register permanent blocks under a zone, or use Bulk Import for large
            inventories.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Block</th>
                  <th>Code</th>
                  <th>Farm</th>
                  <th>Zone</th>
                  <th>Area (ha)</th>
                  <th>Soil</th>
                  <th>Irrigation</th>
                  <th>Current Crop / Variety</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((block) => (
                  <tr key={block.id}>
                    <td>
                      <strong>{block.name}</strong>
                    </td>
                    <td>{block.code || "—"}</td>
                    <td>{block.farm_name}</td>
                    <td>{block.zone_name}</td>
                    <td>{fmtNum(block.area_ha)}</td>
                    <td>{block.soil_type || "—"}</td>
                    <td>{block.irrigation_type || "—"}</td>
                    <td>
                      {block.current_crop
                        ? `${block.current_crop} · ${block.current_variety}`
                        : "—"}
                    </td>
                    <td>
                      <StatusBadge status={block.status} />
                    </td>
                    <td className="row-actions">
                      <button
                        type="button"
                        className="button secondary btn-sm"
                        onClick={() => setDetailId(block.id)}
                      >
                        <Eye size={14} /> View
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            onClick={() => setModalBlock(block)}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            disabled={archiveMutation.isPending}
                            onClick={() =>
                              archiveMutation.mutate({
                                id: block.id,
                                restore: block.status === "archived",
                              })
                            }
                          >
                            {block.status === "archived" ? (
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

      {modalBlock && (
        <BlockFormModal
          existing={modalBlock === "new" ? undefined : modalBlock}
          defaultFarmId={filters.farm_id ?? ""}
          defaultZoneId={filters.zone_id ?? ""}
          onClose={() => setModalBlock(null)}
          onSaved={(msg) => {
            setToast(msg);
            setModalBlock(null);
          }}
        />
      )}

      {detailId !== null && (
        <BlockDetailModal
          blockId={detailId}
          onClose={() => setDetailId(null)}
        />
      )}
    </div>
  );
}

function BlockFormModal({
  existing,
  defaultFarmId,
  defaultZoneId,
  onClose,
  onSaved,
}: {
  existing?: BlockRecord;
  defaultFarmId: string;
  defaultZoneId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const client = useQueryClient();
  const [farmId, setFarmId] = useState(
    existing ? String(existing.farm_id) : defaultFarmId,
  );
  const [zoneId, setZoneId] = useState(
    existing ? String(existing.zone_id) : defaultZoneId,
  );
  const [code, setCode] = useState(existing?.code ?? "");
  const [name, setName] = useState(existing?.name ?? "");
  const [areaHa, setAreaHa] = useState(
    existing?.area_ha != null ? String(existing.area_ha) : "",
  );
  const [soilType, setSoilType] = useState(existing?.soil_type ?? "");
  const [irrigationType, setIrrigationType] = useState(
    existing?.irrigation_type ?? "",
  );
  const [status, setStatus] = useState(
    existing?.status === "archived" ? "active" : (existing?.status ?? "active"),
  );
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [boundaryText, setBoundaryText] = useState(
    existing?.boundary_geojson
      ? JSON.stringify(existing.boundary_geojson, null, 2)
      : "",
  );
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

  const save = useMutation({
    mutationFn: async () => {
      setLocalError("");
      if (!farmId) throw new Error("Select a farm.");
      if (!zoneId) throw new Error("Select a zone.");
      if (!name.trim()) throw new Error("Block name is required.");
      const area = areaHa.trim() ? Number(areaHa) : null;
      if (area !== null && (!Number.isFinite(area) || area <= 0)) {
        throw new Error("Block area must be a positive number (ha).");
      }
      return api(existing ? `/blocks/${existing.id}` : "/blocks", {
        method: existing ? "PUT" : "POST",
        body: JSON.stringify({
          farm_id: Number(farmId),
          zone_id: Number(zoneId),
          code: code.trim() || null,
          name: name.trim(),
          area_ha: area,
          soil_type: soilType.trim() || null,
          irrigation_type: irrigationType.trim() || null,
          boundary_geojson: parseGeoJsonInput(boundaryText),
          status,
          notes: notes.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      invalidateFarmData(client);
      onSaved(existing ? "Block updated." : "Block registered.");
    },
    onError: (err) =>
      setLocalError(
        err instanceof Error ? err.message : "Could not save block.",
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
      title={existing ? `Edit block: ${existing.name}` : "Add Block"}
      subtitle="Select a farm to filter available zones."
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
        <div className="form-grid fm-grid-2">
          <div className="field-group">
            <label htmlFor="block-farm">Farm *</label>
            <SearchableSelect
              id="block-farm"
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
              }}
              loading={farms.isPending}
            />
          </div>
          <div className="field-group">
            <label htmlFor="block-zone">Zone *</label>
            <SearchableSelect
              id="block-zone"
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
              onChange={mark(setZoneId)}
              loading={zones.isFetching}
            />
          </div>
          <label>
            Block name *
            <input
              required
              value={name}
              onChange={(e) => mark(setName)(e.target.value)}
              placeholder="e.g., B11"
            />
          </label>
          <label>
            Block code
            <input
              value={code}
              onChange={(e) => mark(setCode)(e.target.value)}
              placeholder="e.g., BLK-Z1-B11"
            />
          </label>
          <label>
            Block area <small>(ha)</small>
            <input
              type="number"
              step="any"
              min="0.0001"
              value={areaHa}
              onChange={(e) => mark(setAreaHa)(e.target.value)}
              placeholder="e.g., 0.35"
            />
          </label>
          <label>
            Operational status *
            <select
              value={status}
              onChange={(e) => mark(setStatus)(e.target.value)}
            >
              {OPERATIONAL_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Soil type
            <input
              value={soilType}
              onChange={(e) => mark(setSoilType)(e.target.value)}
              placeholder="e.g., Sandy loam, clay loam"
            />
          </label>
          <label>
            Irrigation type
            <input
              value={irrigationType}
              onChange={(e) => mark(setIrrigationType)(e.target.value)}
              placeholder="e.g., Drip, furrow, rainfed"
            />
          </label>
        </div>
        <label>
          Notes
          <textarea
            value={notes}
            onChange={(e) => mark(setNotes)(e.target.value)}
            placeholder="Field access, mulch, or drainage notes…"
          />
        </label>
        <label>
          Optional geographic boundary <small>(GeoJSON)</small>
          <textarea
            className="code-textarea"
            value={boundaryText}
            onChange={(e) => mark(setBoundaryText)(e.target.value)}
            placeholder='{"type":"Polygon","coordinates":[...]}'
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
                : "Add block"}
          </button>
        </div>
      </form>
    </LiquidModal>
  );
}

function BlockDetailModal({
  blockId,
  onClose,
}: {
  blockId: number;
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: ["fm-detail", "block", blockId],
    queryFn: () => api<BlockDetail>(`/blocks/${blockId}`),
  });
  return (
    <LiquidModal
      open
      size="xl"
      title={detail.data?.name ?? "Block details"}
      subtitle={
        detail.data ? `${detail.data.farm_name} · ${detail.data.zone_name}` : ""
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
              <span>Area</span>
              <strong>{fmtNum(detail.data.area_ha, " ha")}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Soil</span>
              <strong>{detail.data.soil_type || "—"}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Irrigation</span>
              <strong>{detail.data.irrigation_type || "—"}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Batches</span>
              <strong>{detail.data.batches.length}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Observations</span>
              <strong>{detail.data.observations.length}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Harvests</span>
              <strong>{detail.data.harvests.length}</strong>
            </div>
          </div>
          <section className="fm-subpanel">
            <h3>Planting batches ({detail.data.batches.length})</h3>
            {detail.data.batches.length === 0 ? (
              <p className="muted">No batches recorded on this block yet.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Cycle</th>
                      <th>Crop / Variety</th>
                      <th>Planting Date</th>
                      <th>Area (ha)</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.data.batches.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <strong>{b.code}</strong>
                        </td>
                        <td>{b.cycle_name}</td>
                        <td>
                          {b.crop_name} · {b.variety_name}
                        </td>
                        <td>
                          {b.planted_on || b.planned_planting_date || "—"}
                        </td>
                        <td>{fmtNum(b.planted_area_ha)}</td>
                        <td>
                          <StatusBadge status={b.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <div className="fm-detail-cols">
            <section className="fm-subpanel">
              <h3>Recent observations ({detail.data.observations.length})</h3>
              {detail.data.observations.length === 0 ? (
                <p className="muted">None recorded.</p>
              ) : (
                <ul className="fm-simple-list">
                  {detail.data.observations.slice(0, 6).map((o) => (
                    <li key={o.id}>
                      {String(o.observed_on)} · {String(o.source)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="fm-subpanel">
              <h3>QA/QC records ({detail.data.quality_records.length})</h3>
              {detail.data.quality_records.length === 0 ? (
                <p className="muted">None recorded.</p>
              ) : (
                <ul className="fm-simple-list">
                  {detail.data.quality_records.slice(0, 6).map((q) => (
                    <li key={q.id}>
                      {String(q.observed_on)} ·{" "}
                      <StatusBadge status={String(q.status)} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="fm-subpanel">
              <h3>Harvest history ({detail.data.harvests.length})</h3>
              {detail.data.harvests.length === 0 ? (
                <p className="muted">None recorded.</p>
              ) : (
                <ul className="fm-simple-list">
                  {detail.data.harvests.slice(0, 6).map((h) => (
                    <li key={h.id}>
                      {String(h.observed_on)} · {String(h.weight_kg)} kg (
                      {String(h.grade)})
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="fm-subpanel">
              <h3>Yield predictions ({detail.data.predictions.length})</h3>
              {detail.data.predictions.length === 0 ? (
                <p className="muted">Awaiting validated models.</p>
              ) : (
                <ul className="fm-simple-list">
                  {detail.data.predictions.slice(0, 6).map((p) => (
                    <li key={p.id}>
                      {String(p.cutoff)} · {String(p.value)} {String(p.unit)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </LiquidModal>
  );
}
