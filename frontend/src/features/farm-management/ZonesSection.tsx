import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Eye, Pencil, Plus, RotateCcw, Search } from "lucide-react";
import { api, post, queryString, type User } from "../../services/api";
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
  type BlockRecord,
  type FarmRecord,
  type ZoneRecord,
} from "./types";

const PAGE_SIZE = 20;

type ZoneDetail = ZoneRecord & { blocks: BlockRecord[] };

export function ZonesSection({ user }: { user: User }) {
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
  const [modalZone, setModalZone] = useState<ZoneRecord | "new" | null>(null);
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
    queryKey: ["fm-zones", params],
    queryFn: () => api<ZoneRecord[]>("/zones" + queryString(params)),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, restore }: { id: number; restore: boolean }) =>
      post(`/zones/${id}/${restore ? "restore" : "archive"}`),
    onSuccess: (_d, vars) => {
      invalidateFarmData(client);
      setToast(
        vars.restore
          ? "Zone restored."
          : "Zone archived. Associated blocks and history preserved.",
      );
    },
  });

  const canEdit = user.permissions.includes("farm");
  const rows = query.data ?? [];

  return (
    <div className="fm-section">
      <div className="page-heading">
        <div>
          <h2>Zones</h2>
          <p>
            Organize permanent farm zones. Duplicate names or codes inside the
            same farm are prevented.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            className="button"
            onClick={() => setModalZone("new")}
          >
            <Plus size={16} /> Add Zone
          </button>
        )}
      </div>

      <section className="glass panel">
        <div className="fm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search zone code or name…"
              aria-label="Search zones"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div
            className="fm-segmented"
            role="group"
            aria-label="Zone status view"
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
          <Empty title="No zones found">
            Add zones to structure your farm into permanent blocks.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Zone</th>
                  <th>Code</th>
                  <th>Farm</th>
                  <th>Zone Area (ha)</th>
                  <th>Blocks</th>
                  <th>Block Area Sum (ha)</th>
                  <th>Active Batches</th>
                  <th>Verified Prod. (kg)</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((zone) => (
                  <tr key={zone.id}>
                    <td>
                      <strong>{zone.name}</strong>
                    </td>
                    <td>{zone.code || "—"}</td>
                    <td>{zone.farm_name}</td>
                    <td>{fmtNum(zone.area_ha)}</td>
                    <td>{zone.block_count}</td>
                    <td>{fmtNum(zone.total_block_area_ha)}</td>
                    <td>{zone.active_batch_count}</td>
                    <td>{fmtNum(zone.verified_production_kg)}</td>
                    <td>
                      <StatusBadge status={zone.status} />
                    </td>
                    <td className="row-actions">
                      <button
                        type="button"
                        className="button secondary btn-sm"
                        onClick={() => setDetailId(zone.id)}
                      >
                        <Eye size={14} /> View
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            onClick={() => setModalZone(zone)}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            disabled={archiveMutation.isPending}
                            onClick={() =>
                              archiveMutation.mutate({
                                id: zone.id,
                                restore: zone.status === "archived",
                              })
                            }
                          >
                            {zone.status === "archived" ? (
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

      {modalZone && (
        <ZoneFormModal
          existing={modalZone === "new" ? undefined : modalZone}
          defaultFarmId={filters.farm_id ?? ""}
          onClose={() => setModalZone(null)}
          onSaved={(msg) => {
            setToast(msg);
            setModalZone(null);
          }}
        />
      )}

      {detailId !== null && (
        <ZoneDetailModal zoneId={detailId} onClose={() => setDetailId(null)} />
      )}
    </div>
  );
}

function ZoneFormModal({
  existing,
  defaultFarmId,
  onClose,
  onSaved,
}: {
  existing?: ZoneRecord;
  defaultFarmId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const client = useQueryClient();
  const farms = useQuery({
    queryKey: ["fm-farms", { limit: "500" }],
    queryFn: () => api<FarmRecord[]>("/farms?limit=500"),
  });

  const [farmId, setFarmId] = useState(
    existing ? String(existing.farm_id) : defaultFarmId,
  );
  const [code, setCode] = useState(existing?.code ?? "");
  const [name, setName] = useState(existing?.name ?? "");
  const [areaHa, setAreaHa] = useState(
    existing?.area_ha != null ? String(existing.area_ha) : "",
  );
  const [status, setStatus] = useState(
    existing?.status === "archived" ? "active" : (existing?.status ?? "active"),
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
      if (!farmId) throw new Error("Select a farm.");
      if (!name.trim()) throw new Error("Zone name is required.");
      const area = areaHa.trim() ? Number(areaHa) : null;
      if (area !== null && (!Number.isFinite(area) || area <= 0)) {
        throw new Error("Zone area must be a positive number (ha).");
      }
      return api(existing ? `/zones/${existing.id}` : "/zones", {
        method: existing ? "PUT" : "POST",
        body: JSON.stringify({
          farm_id: Number(farmId),
          code: code.trim() || null,
          name: name.trim(),
          area_ha: area,
          description: description.trim() || null,
          boundary_geojson: parseGeoJsonInput(boundaryText),
          status,
        }),
      });
    },
    onSuccess: () => {
      invalidateFarmData(client);
      onSaved(existing ? "Zone updated." : "Zone added.");
    },
    onError: (err) =>
      setLocalError(
        err instanceof Error ? err.message : "Could not save zone.",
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
      title={existing ? `Edit zone: ${existing.name}` : "Add Zone"}
      subtitle="Zones belong to a single farm."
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
            <label htmlFor="zone-farm">Farm *</label>
            <SearchableSelect
              id="zone-farm"
              label="Farm"
              required
              disabled={Boolean(existing)}
              options={(farms.data ?? []).map((f) => ({
                value: String(f.id),
                label: f.name,
                sublabel: f.code || "",
              }))}
              value={farmId}
              onChange={mark(setFarmId)}
              loading={farms.isPending}
            />
          </div>
          <label>
            Zone code
            <input
              value={code}
              onChange={(e) => mark(setCode)(e.target.value)}
              placeholder="e.g., Z-01"
            />
          </label>
          <label>
            Zone name *
            <input
              required
              value={name}
              onChange={(e) => mark(setName)(e.target.value)}
              placeholder="e.g., Zone 1"
            />
          </label>
          <label>
            Zone area <small>(ha)</small>
            <input
              type="number"
              step="any"
              min="0.0001"
              value={areaHa}
              onChange={(e) => mark(setAreaHa)(e.target.value)}
              placeholder="e.g., 2.4"
            />
          </label>
          <label>
            Status *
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
            placeholder="Optional drainage, slope, or access notes…"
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
                : "Add zone"}
          </button>
        </div>
      </form>
    </LiquidModal>
  );
}

function ZoneDetailModal({
  zoneId,
  onClose,
}: {
  zoneId: number;
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: ["fm-detail", "zone", zoneId],
    queryFn: () => api<ZoneDetail>(`/zones/${zoneId}`),
  });
  return (
    <LiquidModal
      open
      size="lg"
      title={detail.data?.name ?? "Zone details"}
      subtitle={detail.data?.farm_name}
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
              <span>Zone area</span>
              <strong>{fmtNum(detail.data.area_ha, " ha")}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Blocks</span>
              <strong>{detail.data.block_count}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Sum block area</span>
              <strong>{fmtNum(detail.data.total_block_area_ha, " ha")}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Active batches</span>
              <strong>{detail.data.active_batch_count}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Verified prod.</span>
              <strong>
                {fmtNum(detail.data.verified_production_kg, " kg")}
              </strong>
            </div>
          </div>
          {detail.data.description && <p>{detail.data.description}</p>}
          <section className="fm-subpanel">
            <h3>Associated blocks ({detail.data.blocks.length})</h3>
            {detail.data.blocks.length === 0 ? (
              <p className="muted">No blocks in this zone yet.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Block</th>
                      <th>Code</th>
                      <th>Area (ha)</th>
                      <th>Current crop</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.data.blocks.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <strong>{b.name}</strong>
                        </td>
                        <td>{b.code || "—"}</td>
                        <td>{fmtNum(b.area_ha)}</td>
                        <td>
                          {b.current_crop
                            ? `${b.current_crop} · ${b.current_variety}`
                            : "—"}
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
