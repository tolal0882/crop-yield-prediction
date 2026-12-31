import { lazy, Suspense, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  UserPlus,
  Trash2,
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
  fmtNum,
  invalidateFarmData,
  OPERATIONAL_STATUS_OPTIONS,
  parseGeoJsonInput,
  type BatchRecord,
  type CycleRecord,
  type FarmRecord,
  type LocationRecord,
  type ManagerUser,
  type ZoneRecord,
  type BlockRecord,
} from "./types";

const FarmMap = lazy(() => import("../../components/maps/FarmMap"));
const PAGE_SIZE = 20;

type FarmDetail = FarmRecord & {
  location: LocationRecord | null;
  zones: ZoneRecord[];
  blocks: BlockRecord[];
  cycles: CycleRecord[];
  active_batches: BatchRecord[];
  assigned_managers: ManagerUser[];
};

const FARM_TYPES = [
  "Commercial farm",
  "Research / trial station",
  "Smallholder cooperative",
  "Greenhouse / protected",
  "Mixed agriculture",
];

export function FarmsSection({ user }: { user: User }) {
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
  const [modalFarm, setModalFarm] = useState<FarmRecord | "new" | null>(null);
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
    queryKey: ["fm-farms", params],
    queryFn: () => api<FarmRecord[]>("/farms" + queryString(params)),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, restore }: { id: number; restore: boolean }) =>
      post(`/farms/${id}/${restore ? "restore" : "archive"}`),
    onSuccess: (_d, vars) => {
      invalidateFarmData(client);
      setToast(
        vars.restore
          ? "Farm restored."
          : "Farm archived. Historical records preserved.",
      );
    },
  });

  const isAdmin = user.permissions.includes("admin");
  const canEdit = isAdmin || user.permissions.includes("farm");
  const rows = query.data ?? [];

  return (
    <div className="fm-section">
      <div className="page-heading">
        <div>
          <h2>Farms</h2>
          <p>
            Register operational farms, assign managers, and review live
            cultivation summaries.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            className="button"
            onClick={() => setModalFarm("new")}
          >
            <Plus size={16} /> Add Farm
          </button>
        )}
      </div>

      <section className="glass panel">
        <div className="fm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search farm code or name…"
              aria-label="Search farms"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div
            className="fm-segmented"
            role="group"
            aria-label="Farm status view"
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
          <Empty title="No farms found">
            Register a farm or adjust your global filters to see matching
            records.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Farm</th>
                  <th>Code</th>
                  <th>Location</th>
                  <th>Type</th>
                  <th>Area (ha)</th>
                  <th>Manager</th>
                  <th>Zones / Blocks</th>
                  <th>Active Batches</th>
                  <th>Verified Prod. (kg)</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((farm) => (
                  <tr key={farm.id}>
                    <td>
                      <strong>{farm.name}</strong>
                    </td>
                    <td>{farm.code || "—"}</td>
                    <td title={farm.location_label}>
                      {farm.location_label || "—"}
                    </td>
                    <td>{farm.farm_type || "—"}</td>
                    <td>{fmtNum(farm.total_area_ha)}</td>
                    <td>{farm.manager_name || "—"}</td>
                    <td>
                      {farm.stats.total_zones} / {farm.stats.total_blocks}
                    </td>
                    <td>{farm.stats.active_batches}</td>
                    <td>{fmtNum(farm.stats.verified_production_kg)}</td>
                    <td>
                      <StatusBadge status={farm.status} />
                    </td>
                    <td className="row-actions">
                      <button
                        type="button"
                        className="button secondary btn-sm"
                        onClick={() => setDetailId(farm.id)}
                        title="View farm details"
                      >
                        <Eye size={14} /> View
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            onClick={() => setModalFarm(farm)}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            disabled={archiveMutation.isPending}
                            onClick={() =>
                              archiveMutation.mutate({
                                id: farm.id,
                                restore: farm.status === "archived",
                              })
                            }
                          >
                            {farm.status === "archived" ? (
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

      {modalFarm && (
        <FarmFormModal
          existing={modalFarm === "new" ? undefined : modalFarm}
          defaultLocationId={filters.location_id ?? ""}
          isAdmin={isAdmin}
          onClose={() => setModalFarm(null)}
          onSaved={(msg) => {
            setToast(msg);
            setModalFarm(null);
          }}
        />
      )}

      {detailId !== null && (
        <FarmDetailModal
          farmId={detailId}
          isAdmin={isAdmin}
          onClose={() => setDetailId(null)}
        />
      )}
    </div>
  );
}

function FarmFormModal({
  existing,
  defaultLocationId,
  isAdmin,
  onClose,
  onSaved,
}: {
  existing?: FarmRecord;
  defaultLocationId: string;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const client = useQueryClient();
  const locations = useQuery({
    queryKey: ["fm-locations", { limit: "500" }],
    queryFn: () => api<LocationRecord[]>("/locations?limit=500"),
  });
  const managers = useQuery({
    queryKey: ["fm-manager-candidates"],
    queryFn: () => api<ManagerUser[]>("/farms/managers/candidates"),
    enabled: isAdmin,
  });

  const [code, setCode] = useState(existing?.code ?? "");
  const [name, setName] = useState(existing?.name ?? "");
  const [farmType, setFarmType] = useState(existing?.farm_type ?? "");
  const [totalArea, setTotalArea] = useState(
    existing?.total_area_ha != null ? String(existing.total_area_ha) : "",
  );
  const [locationId, setLocationId] = useState(
    existing ? String(existing.location_id) : defaultLocationId,
  );
  const [managerId, setManagerId] = useState(
    existing?.manager_user_id ? String(existing.manager_user_id) : "",
  );
  const [status, setStatus] = useState(
    existing?.status === "archived" ? "active" : (existing?.status ?? "active"),
  );
  const [registeredOn, setRegisteredOn] = useState(
    existing?.registered_on ?? "",
  );
  const [description, setDescription] = useState(existing?.description ?? "");
  const [boundaryText, setBoundaryText] = useState(
    existing?.boundary_geojson
      ? JSON.stringify(existing.boundary_geojson, null, 2)
      : "",
  );
  const [dirty, setDirty] = useState(false);
  const [localError, setLocalError] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      setLocalError("");
      if (!name.trim()) throw new Error("Farm name is required.");
      if (!locationId) throw new Error("Select a farm location.");
      const areaVal = totalArea.trim() ? Number(totalArea) : null;
      if (areaVal !== null && (!Number.isFinite(areaVal) || areaVal <= 0)) {
        throw new Error("Total farm area must be a positive number (ha).");
      }
      const boundary = parseGeoJsonInput(boundaryText);
      const body = {
        code: code.trim() || null,
        name: name.trim(),
        farm_type: farmType.trim() || null,
        total_area_ha: areaVal,
        location_id: Number(locationId),
        manager_user_id: managerId ? Number(managerId) : null,
        status,
        registered_on: registeredOn || null,
        description: description.trim() || null,
        boundary_geojson: boundary,
      };
      return api(existing ? `/farms/${existing.id}` : "/farms", {
        method: existing ? "PUT" : "POST",
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      invalidateFarmData(client);
      onSaved(existing ? "Farm updated." : "Farm registered.");
    },
    onError: (err) =>
      setLocalError(
        err instanceof Error ? err.message : "Could not save farm.",
      ),
  });

  const mark =
    <T,>(setter: (v: T) => void) =>
    (v: T) => {
      setDirty(true);
      setter(v);
    };

  const selectedLocation = (locations.data ?? []).find(
    (l) => String(l.id) === locationId,
  );
  let parsedBoundary = null;
  if (boundaryText.trim()) {
    try {
      parsedBoundary = parseGeoJsonInput(boundaryText);
    } catch {
      parsedBoundary = null;
    }
  }

  return (
    <LiquidModal
      open
      title={existing ? `Edit farm: ${existing.name}` : "Add Farm"}
      subtitle="Fields marked with * are required."
      dirty={dirty}
      onClose={onClose}
    >
      <form
        className="fm-form"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <div className="form-grid fm-grid-2">
          <label>
            Farm name *
            <input
              required
              value={name}
              onChange={(e) => mark(setName)(e.target.value)}
              placeholder="e.g., Pursat Chili Research Farm"
            />
          </label>
          <label>
            Farm code
            <input
              value={code}
              onChange={(e) => mark(setCode)(e.target.value)}
              placeholder="e.g., FM-PST-01"
            />
          </label>
          <div className="field-group">
            <label htmlFor="farm-location">Farm location *</label>
            <SearchableSelect
              id="farm-location"
              label="Farm location"
              required
              options={(locations.data ?? []).map((l) => ({
                value: String(l.id),
                label: l.display_name,
                sublabel:
                  l.latitude != null
                    ? `${l.latitude.toFixed(4)}, ${l.longitude?.toFixed(4)}`
                    : "No GPS",
              }))}
              value={locationId}
              onChange={mark(setLocationId)}
              loading={locations.isPending}
            />
          </div>
          <label>
            Farm type
            <select
              value={farmType}
              onChange={(e) => mark(setFarmType)(e.target.value)}
            >
              <option value="">Select type…</option>
              {FARM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Total area <small>(ha)</small>
            <input
              type="number"
              step="any"
              min="0.0001"
              value={totalArea}
              onChange={(e) => mark(setTotalArea)(e.target.value)}
              placeholder="e.g., 12.5"
            />
          </label>
          <label>
            Registration date
            <input
              type="date"
              value={registeredOn}
              onChange={(e) => mark(setRegisteredOn)(e.target.value)}
            />
          </label>
          {isAdmin && (
            <div className="field-group">
              <label htmlFor="farm-manager">Primary farm manager</label>
              <SearchableSelect
                id="farm-manager"
                label="Primary farm manager"
                allLabel="Unassigned"
                options={(managers.data ?? []).map((m) => ({
                  value: String(m.id),
                  label: m.name,
                  sublabel: `${m.email} · ${m.role}`,
                }))}
                value={managerId}
                onChange={mark(setManagerId)}
                loading={managers.isPending}
              />
            </div>
          )}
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
        </div>
        <label>
          Description
          <textarea
            value={description}
            onChange={(e) => mark(setDescription)(e.target.value)}
            placeholder="Production focus, terrain notes, or cooperative background…"
          />
        </label>
        <div className="fm-subpanel">
          <h3>Interactive Map — view location &amp; draw farm boundary</h3>
          <Suspense fallback={<Loading />}>
            <FarmMap
              height={260}
              rows={
                selectedLocation
                  ? [selectedLocation as unknown as RecordRow]
                  : []
              }
              pickedPoint={
                selectedLocation?.latitude != null &&
                selectedLocation?.longitude != null
                  ? {
                      latitude: selectedLocation.latitude,
                      longitude: selectedLocation.longitude,
                    }
                  : null
              }
              pickedElevation={selectedLocation?.elevation_m ?? null}
              pickedBoundary={parsedBoundary}
              onBoundaryChange={(geoJson) => {
                setDirty(true);
                setBoundaryText(
                  geoJson ? JSON.stringify(geoJson, null, 2) : "",
                );
              }}
            />
          </Suspense>
        </div>
        <label>
          Optional geographic boundary{" "}
          <small>(GeoJSON Polygon / MultiPolygon)</small>
          <textarea
            className="code-textarea"
            value={boundaryText}
            onChange={(e) => mark(setBoundaryText)(e.target.value)}
            placeholder='{"type":"Polygon","coordinates":[[[103.9,12.5],[103.91,12.5],[103.91,12.51],[103.9,12.51],[103.9,12.5]]]}'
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
                : "Register farm"}
          </button>
        </div>
      </form>
    </LiquidModal>
  );
}

function FarmDetailModal({
  farmId,
  isAdmin,
  onClose,
}: {
  farmId: number;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [assignId, setAssignId] = useState("");
  const detail = useQuery({
    queryKey: ["fm-detail", "farm", farmId],
    queryFn: () => api<FarmDetail>(`/farms/${farmId}`),
  });
  const candidates = useQuery({
    queryKey: ["fm-manager-candidates"],
    queryFn: () => api<ManagerUser[]>("/farms/managers/candidates"),
    enabled: isAdmin,
  });

  const assign = useMutation({
    mutationFn: () =>
      post(`/farms/${farmId}/managers`, {
        user_id: Number(assignId),
        set_primary: false,
      }),
    onSuccess: () => {
      setAssignId("");
      invalidateFarmData(client);
    },
  });
  const remove = useMutation({
    mutationFn: (managerId: number) =>
      api(`/farms/${farmId}/managers/${managerId}`, { method: "DELETE" }),
    onSuccess: () => invalidateFarmData(client),
  });

  return (
    <LiquidModal
      open
      size="xl"
      title={detail.data?.name ?? "Farm details"}
      subtitle={detail.data?.location_label}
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
              <span>Zones</span>
              <strong>{detail.data.stats.total_zones}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Blocks</span>
              <strong>{detail.data.stats.total_blocks}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Active batches</span>
              <strong>{detail.data.stats.active_batches}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Planted area</span>
              <strong>
                {fmtNum(detail.data.stats.planted_area_ha, " ha")}
              </strong>
            </div>
            <div className="fm-mini-stat">
              <span>Active cycles</span>
              <strong>{detail.data.stats.active_cycles}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Verified prod.</span>
              <strong>
                {fmtNum(detail.data.stats.verified_production_kg, " kg")}
              </strong>
            </div>
          </div>

          {detail.data.stats.cultivated_crops.length > 0 && (
            <p className="fm-tags-line">
              <strong>Cultivated crops:</strong>{" "}
              {detail.data.stats.cultivated_crops.map((c) => (
                <span key={c} className="status-badge tone-green">
                  {c}
                </span>
              ))}
            </p>
          )}

          {(detail.data.location?.latitude != null ||
            detail.data.boundary_geojson) && (
            <Suspense fallback={<Loading />}>
              <FarmMap
                height={240}
                rows={[
                  {
                    id: detail.data.id,
                    name: detail.data.name,
                    latitude: detail.data.location?.latitude,
                    longitude: detail.data.location?.longitude,
                    boundary_geojson:
                      detail.data.boundary_geojson ??
                      detail.data.location?.boundary_geojson,
                  } as RecordRow,
                ]}
              />
            </Suspense>
          )}

          <section className="fm-subpanel">
            <h3>Authorized farm managers</h3>
            <div className="fm-manager-list">
              {detail.data.assigned_managers.length === 0 ? (
                <p className="muted">No managers explicitly assigned yet.</p>
              ) : (
                detail.data.assigned_managers.map((m) => (
                  <div key={m.id} className="fm-manager-row">
                    <span>
                      <strong>{m.name}</strong> · {m.email}{" "}
                      <small>({m.role})</small>
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Remove ${m.name}`}
                        onClick={() => remove.mutate(m.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
            {isAdmin && (
              <div className="fm-inline-assign">
                <SearchableSelect
                  label="Assign manager"
                  placeholder="Select user to assign…"
                  options={(candidates.data ?? []).map((c) => ({
                    value: String(c.id),
                    label: c.name,
                    sublabel: `${c.email} · ${c.role}`,
                  }))}
                  value={assignId}
                  onChange={setAssignId}
                />
                <button
                  type="button"
                  className="button secondary"
                  disabled={!assignId || assign.isPending}
                  onClick={() => assign.mutate()}
                >
                  <UserPlus size={14} /> Assign
                </button>
              </div>
            )}
          </section>

          <div className="fm-detail-cols">
            <section className="fm-subpanel">
              <h3>Zones ({detail.data.zones.length})</h3>
              {detail.data.zones.length === 0 ? (
                <p className="muted">No zones yet.</p>
              ) : (
                <ul className="fm-simple-list">
                  {detail.data.zones.map((z) => (
                    <li key={z.id}>
                      <strong>{z.name}</strong> {z.code && `(${z.code})`} —{" "}
                      {fmtNum(z.area_ha, " ha")}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="fm-subpanel">
              <h3>Production cycles ({detail.data.cycles.length})</h3>
              {detail.data.cycles.length === 0 ? (
                <p className="muted">No production cycles yet.</p>
              ) : (
                <ul className="fm-simple-list">
                  {detail.data.cycles.map((c) => (
                    <li key={c.id}>
                      <strong>{c.name}</strong> · {c.season} {c.year}{" "}
                      <StatusBadge status={c.status} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <section className="fm-subpanel">
            <h3>
              Active planting batches ({detail.data.active_batches.length})
            </h3>
            {detail.data.active_batches.length === 0 ? (
              <p className="muted">No active planting batches.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Batch</th>
                      <th>Block</th>
                      <th>Crop / Variety</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.data.active_batches.map((b) => (
                      <tr key={b.id}>
                        <td>{b.code}</td>
                        <td>
                          {b.block_name} ({b.zone_name})
                        </td>
                        <td>
                          {b.crop_name} · {b.variety_name}
                        </td>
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
        </div>
      )}
    </LiquidModal>
  );
}
