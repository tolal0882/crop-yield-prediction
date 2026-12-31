import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CheckCircle2,
  Eye,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import { api, post, queryString, type User } from "../../services/api";
import { useNavCrumbs, useWorkspace } from "../../stores/workspace";
import { Empty, ErrorMessage, Loading } from "../../components/glass/Feedback";
import { LiquidModal } from "../../components/glass/LiquidModal";
import { SearchableSelect } from "../../components/glass/SearchableSelect";
import { StatusBadge } from "../../components/glass/StatusBadge";
import { DataChart } from "../AsyncChart";
import {
  CYCLE_STATUS_OPTIONS,
  fmtNum,
  invalidateFarmData,
  type BatchRecord,
  type CycleRecord,
  type FarmRecord,
} from "./types";

const PAGE_SIZE = 20;

type CycleDetail = CycleRecord & {
  batches: BatchRecord[];
  forecasts: { id: number; cutoff: string; value: number; unit: string }[];
  comparison: {
    id: number;
    name: string;
    year: number;
    season: string;
    cultivated_area_ha: number;
    verified_production_kg: number;
  }[];
};

const SEASON_PRESETS = ["Dry season", "Rainy season", "Custom"];

export function CyclesSection({ user }: { user: User }) {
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
  const [modalCycle, setModalCycle] = useState<CycleRecord | "new" | null>(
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
    queryKey: ["fm-cycles", params],
    queryFn: () => api<CycleRecord[]>("/cycles" + queryString(params)),
  });

  const transition = useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: number;
      action: "activate" | "complete" | "archive" | "restore";
    }) => post(`/cycles/${id}/${action}`),
    onSuccess: (_d, vars) => {
      invalidateFarmData(client);
      setToast(`Production cycle ${vars.action}d.`);
    },
  });

  const canEdit = user.permissions.includes("farm");
  const rows = query.data ?? [];

  return (
    <div className="fm-section">
      <div className="page-heading">
        <div>
          <h2>Production cycles</h2>
          <p>
            Plan dry, rainy, or multi-year production seasons supporting
            multiple crops per farm.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            className="button"
            onClick={() => setModalCycle("new")}
          >
            <Plus size={16} /> Add Production Cycle
          </button>
        )}
      </div>

      <section className="glass panel">
        <div className="fm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search cycle code, name, or season…"
              aria-label="Search production cycles"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div
            className="fm-segmented"
            role="group"
            aria-label="Cycle status view"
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
        {transition.isError && <ErrorMessage error={transition.error} />}

        {query.isPending ? (
          <Loading />
        ) : query.isError ? (
          <ErrorMessage error={query.error} />
        ) : rows.length === 0 ? (
          <Empty title="No production cycles found">
            Create a production cycle to organize planting batches by season and
            year.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Cycle</th>
                  <th>Code</th>
                  <th>Farm</th>
                  <th>Season / Year</th>
                  <th>Planned Period</th>
                  <th>Batches</th>
                  <th>Cultivated Area (ha)</th>
                  <th>Verified Prod. (kg)</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((cycle) => (
                  <tr key={cycle.id}>
                    <td>
                      <strong>{cycle.name}</strong>
                    </td>
                    <td>{cycle.code || "—"}</td>
                    <td>{cycle.farm_name}</td>
                    <td>
                      {cycle.season} · {cycle.year}
                    </td>
                    <td>
                      {cycle.planned_start_date || "—"} →{" "}
                      {cycle.planned_end_date || "—"}
                    </td>
                    <td>{cycle.batch_count}</td>
                    <td>{fmtNum(cycle.cultivated_area_ha)}</td>
                    <td>{fmtNum(cycle.verified_production_kg)}</td>
                    <td>
                      <StatusBadge status={cycle.status} />
                    </td>
                    <td className="row-actions">
                      <button
                        type="button"
                        className="button secondary btn-sm"
                        onClick={() => setDetailId(cycle.id)}
                      >
                        <Eye size={14} /> View
                      </button>
                      {canEdit && (
                        <>
                          {cycle.status === "planned" && (
                            <button
                              type="button"
                              className="button secondary btn-sm"
                              onClick={() =>
                                transition.mutate({
                                  id: cycle.id,
                                  action: "activate",
                                })
                              }
                            >
                              <Play size={14} /> Activate
                            </button>
                          )}
                          {cycle.status === "active" && (
                            <button
                              type="button"
                              className="button secondary btn-sm"
                              onClick={() =>
                                transition.mutate({
                                  id: cycle.id,
                                  action: "complete",
                                })
                              }
                            >
                              <CheckCircle2 size={14} /> Complete
                            </button>
                          )}
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            onClick={() => setModalCycle(cycle)}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            onClick={() =>
                              transition.mutate({
                                id: cycle.id,
                                action:
                                  cycle.status === "archived"
                                    ? "restore"
                                    : "archive",
                              })
                            }
                          >
                            {cycle.status === "archived" ? (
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

      {modalCycle && (
        <CycleFormModal
          existing={modalCycle === "new" ? undefined : modalCycle}
          defaultFarmId={filters.farm_id ?? ""}
          onClose={() => setModalCycle(null)}
          onSaved={(msg) => {
            setToast(msg);
            setModalCycle(null);
          }}
        />
      )}

      {detailId !== null && (
        <CycleDetailModal
          cycleId={detailId}
          onClose={() => setDetailId(null)}
        />
      )}
    </div>
  );
}

function CycleFormModal({
  existing,
  defaultFarmId,
  onClose,
  onSaved,
}: {
  existing?: CycleRecord;
  defaultFarmId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const client = useQueryClient();
  const farms = useQuery({
    queryKey: ["fm-farms", { limit: "500" }],
    queryFn: () => api<FarmRecord[]>("/farms?limit=500"),
  });

  const isPreset =
    existing && SEASON_PRESETS.slice(0, 2).includes(existing.season);
  const [farmId, setFarmId] = useState(
    existing ? String(existing.farm_id) : defaultFarmId,
  );
  const [code, setCode] = useState(existing?.code ?? "");
  const [name, setName] = useState(existing?.name ?? "");
  const [year, setYear] = useState(
    existing ? String(existing.year) : String(new Date().getFullYear()),
  );
  const [seasonType, setSeasonType] = useState(
    existing ? (isPreset ? existing.season : "Custom") : "Dry season",
  );
  const [customSeason, setCustomSeason] = useState(
    existing && !isPreset ? existing.season : "",
  );
  const [plannedStart, setPlannedStart] = useState(
    existing?.planned_start_date ?? "",
  );
  const [plannedEnd, setPlannedEnd] = useState(
    existing?.planned_end_date ?? "",
  );
  const [actualStart, setActualStart] = useState(
    existing?.actual_start_date ?? "",
  );
  const [actualEnd, setActualEnd] = useState(existing?.actual_end_date ?? "");
  const [status, setStatus] = useState(
    existing?.status === "archived"
      ? "planned"
      : (existing?.status ?? "planned"),
  );
  const [objectives, setObjectives] = useState(existing?.objectives ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [dirty, setDirty] = useState(false);
  const [localError, setLocalError] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      setLocalError("");
      if (!farmId) throw new Error("Select a farm.");
      if (!name.trim()) throw new Error("Cycle name is required.");
      const season = seasonType === "Custom" ? customSeason.trim() : seasonType;
      if (!season) throw new Error("Enter a season label.");
      if (plannedStart && plannedEnd && plannedEnd < plannedStart) {
        throw new Error(
          "Planned end date must be on or after planned start date.",
        );
      }
      if (actualStart && actualEnd && actualEnd < actualStart) {
        throw new Error(
          "Actual end date must be on or after actual start date.",
        );
      }
      return api(existing ? `/cycles/${existing.id}` : "/cycles", {
        method: existing ? "PUT" : "POST",
        body: JSON.stringify({
          farm_id: Number(farmId),
          code: code.trim() || null,
          name: name.trim(),
          season,
          year: Number(year),
          planned_start_date: plannedStart || null,
          planned_end_date: plannedEnd || null,
          actual_start_date: actualStart || null,
          actual_end_date: actualEnd || null,
          status,
          objectives: objectives.trim() || null,
          notes: notes.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      invalidateFarmData(client);
      onSaved(
        existing ? "Production cycle updated." : "Production cycle created.",
      );
    },
    onError: (err) =>
      setLocalError(
        err instanceof Error ? err.message : "Could not save cycle.",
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
      title={existing ? `Edit cycle: ${existing.name}` : "Add Production Cycle"}
      subtitle="Supports dry, rainy, and multi-year custom periods."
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
            <label htmlFor="cycle-farm">Farm *</label>
            <SearchableSelect
              id="cycle-farm"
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
            Cycle code
            <input
              value={code}
              onChange={(e) => mark(setCode)(e.target.value)}
              placeholder="e.g., CY-2026-DRY"
            />
          </label>
          <label>
            Cycle name *
            <input
              required
              value={name}
              onChange={(e) => mark(setName)(e.target.value)}
              placeholder="e.g., 2026–2027 Dry Season"
            />
          </label>
          <label>
            Production year *
            <input
              type="number"
              min="1990"
              max="2100"
              required
              value={year}
              onChange={(e) => mark(setYear)(e.target.value)}
            />
          </label>
          <label>
            Season *
            <select
              value={seasonType}
              onChange={(e) => mark(setSeasonType)(e.target.value)}
            >
              {SEASON_PRESETS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          {seasonType === "Custom" && (
            <label>
              Custom season label *
              <input
                required
                value={customSeason}
                onChange={(e) => mark(setCustomSeason)(e.target.value)}
                placeholder="e.g., Transition / Trial"
              />
            </label>
          )}
          <label>
            Status *
            <select
              value={status}
              onChange={(e) => mark(setStatus)(e.target.value)}
            >
              {CYCLE_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Planned start date
            <input
              type="date"
              value={plannedStart}
              onChange={(e) => mark(setPlannedStart)(e.target.value)}
            />
          </label>
          <label>
            Planned end date
            <input
              type="date"
              value={plannedEnd}
              onChange={(e) => mark(setPlannedEnd)(e.target.value)}
            />
          </label>
          <label>
            Actual start date
            <input
              type="date"
              value={actualStart}
              onChange={(e) => mark(setActualStart)(e.target.value)}
            />
          </label>
          <label>
            Actual end date
            <input
              type="date"
              value={actualEnd}
              onChange={(e) => mark(setActualEnd)(e.target.value)}
            />
          </label>
        </div>
        <label>
          Production objectives
          <textarea
            value={objectives}
            onChange={(e) => mark(setObjectives)(e.target.value)}
            placeholder="Target crops, trials, or yield goals…"
          />
        </label>
        <label>
          Notes
          <textarea
            value={notes}
            onChange={(e) => mark(setNotes)(e.target.value)}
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
                : "Create cycle"}
          </button>
        </div>
      </form>
    </LiquidModal>
  );
}

function CycleDetailModal({
  cycleId,
  onClose,
}: {
  cycleId: number;
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: ["fm-detail", "cycle", cycleId],
    queryFn: () => api<CycleDetail>(`/cycles/${cycleId}`),
  });
  return (
    <LiquidModal
      open
      size="xl"
      title={detail.data?.name ?? "Production cycle"}
      subtitle={
        detail.data
          ? `${detail.data.farm_name} · ${detail.data.season} ${detail.data.year}`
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
              <span>Batches</span>
              <strong>{detail.data.batch_count}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Cultivated area</span>
              <strong>{fmtNum(detail.data.cultivated_area_ha, " ha")}</strong>
            </div>
            <div className="fm-mini-stat">
              <span>Verified prod.</span>
              <strong>
                {fmtNum(detail.data.verified_production_kg, " kg")}
              </strong>
            </div>
            <div className="fm-mini-stat">
              <span>Forecasts</span>
              <strong>{detail.data.forecast_count}</strong>
            </div>
          </div>

          {detail.data.crops.length > 0 && (
            <p className="fm-tags-line">
              <strong>Crops in cycle:</strong>{" "}
              {detail.data.crops.map((c) => (
                <span key={c} className="status-badge tone-green">
                  {c}
                </span>
              ))}
            </p>
          )}

          {detail.data.comparison.length > 1 && (
            <section className="fm-subpanel">
              <h3>Historical cycle comparison (verified kg)</h3>
              <DataChart
                label="Verified production by cycle"
                option={{
                  tooltip: { trigger: "axis" },
                  grid: { left: 56, right: 20, top: 20, bottom: 48 },
                  xAxis: {
                    type: "category",
                    data: detail.data.comparison.map(
                      (c) => `${c.name} (${c.year})`,
                    ),
                  },
                  yAxis: { type: "value", name: "kg" },
                  series: [
                    {
                      type: "bar",
                      data: detail.data.comparison.map(
                        (c) => c.verified_production_kg,
                      ),
                      itemStyle: { color: "#4e9453" },
                    },
                  ],
                }}
              />
            </section>
          )}

          <section className="fm-subpanel">
            <h3>Associated planting batches ({detail.data.batches.length})</h3>
            {detail.data.batches.length === 0 ? (
              <p className="muted">No batches in this cycle yet.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Batch</th>
                      <th>Block</th>
                      <th>Crop / Variety</th>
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
                        <td>
                          {b.block_name} ({b.zone_name})
                        </td>
                        <td>
                          {b.crop_name} · {b.variety_name}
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
        </div>
      )}
    </LiquidModal>
  );
}
