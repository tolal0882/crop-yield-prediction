import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, PackageCheck, Plus, Scale, Search } from "lucide-react";
import { api, post, type RecordRow, type User } from "../../services/api";
import { Empty, ErrorMessage, Loading } from "../../components/glass/Feedback";
import { StatusBadge } from "../../components/glass/StatusBadge";
import { AdminKpiCard, AdminPageHeader } from "../admin/AdminPrimitives";

type FarmOpt = { id: number; name: string };
type BatchOpt = {
  id: number;
  farm_id: number;
  code: string;
  zone_name?: string;
  block_name?: string;
};

export function HarvestTeamWorkspace({ user }: { user: User }) {
  const client = useQueryClient();
  const [farmId, setFarmId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [observedOn, setObservedOn] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [weightKg, setWeightKg] = useState("");
  const [ripeness, setRipeness] = useState("Red ripe");
  const [grade, setGrade] = useState("Grade A");
  const [roundNum, setRoundNum] = useState("1");
  const [source, setSource] = useState(`Harvest weigh-in (${user.name})`);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "verified" | "pending"
  >("all");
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
  const harvestsQuery = useQuery({
    queryKey: ["ops-harvests"],
    queryFn: () => api<RecordRow[]>("/harvests?limit=200"),
  });

  const canLog =
    user.permissions.includes("farm") || user.permissions.includes("admin");
  const canVerify =
    user.permissions.includes("review") || user.permissions.includes("admin");

  const saveHarvest = useMutation({
    mutationFn: () =>
      post("/harvests", {
        farm_id: Number(farmId),
        batch_id: Number(batchId),
        observed_on: observedOn,
        available_on: observedOn,
        source: source.trim() || `Harvest weigh-in (${user.name})`,
        weight_kg: Number(weightKg),
        ripeness,
        grade,
        round: roundNum.trim() ? Number(roundNum) : null,
        verified: false,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["ops-harvests"] });
      void client.invalidateQueries({ queryKey: ["ml-readiness"] });
      setWeightKg("");
      setToast(
        "Harvest collection recorded (awaiting agronomic verification).",
      );
    },
  });

  const verifyMutation = useMutation({
    mutationFn: (id: number) => post(`/harvests/${id}/verify`),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["ops-harvests"] });
      void client.invalidateQueries({ queryKey: ["ml-readiness"] });
      setToast("Harvest record verified.");
    },
  });

  const rows = harvestsQuery.data ?? [];
  const totalKg = rows.reduce((sum, r) => sum + Number(r.weight_kg ?? 0), 0);
  const verifiedKg = rows
    .filter((r) => Boolean(r.verified))
    .reduce((sum, r) => sum + Number(r.weight_kg ?? 0), 0);
  const pendingCount = rows.filter((r) => !r.verified).length;

  const batches = batchesQuery.data ?? [];
  const batchMap = useMemo(
    () => new Map(batches.map((b) => [b.id, b.code])),
    [batches],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === "verified" && !r.verified) return false;
      if (statusFilter === "pending" && r.verified) return false;
      if (q && !JSON.stringify(r).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, statusFilter, search]);

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="HARVEST OPERATIONS"
        title="Harvest Logging & Grading"
        description="Record weighed harvest rounds by batch, ripeness, and grade. Agronomists verify records before AI model training."
      />

      <div className="adm-kpi-grid">
        <AdminKpiCard
          label="Total Recorded (kg)"
          value={totalKg.toFixed(1)}
          hint={`${rows.length} harvest events`}
          icon={<Scale size={16} />}
        />
        <AdminKpiCard
          label="Verified Yield (kg)"
          value={verifiedKg.toFixed(1)}
          hint="Approved for AI training"
          icon={<CheckCircle2 size={16} />}
          tone="green"
        />
        <AdminKpiCard
          label="Pending Review"
          value={pendingCount}
          hint="Awaiting agronomist check"
          icon={<PackageCheck size={16} />}
          tone={pendingCount > 0 ? "amber" : "green"}
        />
        <AdminKpiCard
          label="Active Batches"
          value={batches.length}
          hint="Available for harvest"
          icon={<Plus size={16} />}
          tone="blue"
        />
      </div>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {saveHarvest.isError && <ErrorMessage error={saveHarvest.error} />}
      {verifyMutation.isError && <ErrorMessage error={verifyMutation.error} />}

      {canLog && (
        <section className="glass panel">
          <div className="panel-heading">
            <div>
              <h2>Log harvest weigh-in</h2>
              <p>
                Enter measured weights only — never substitute missing weights
                with zero.
              </p>
            </div>
          </div>
          <form
            className="fm-form"
            onSubmit={(e) => {
              e.preventDefault();
              setToast("");
              saveHarvest.mutate();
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
                Harvest date *
                <input
                  type="date"
                  required
                  value={observedOn}
                  onChange={(e) => setObservedOn(e.target.value)}
                />
              </label>
              <label>
                Weight (kg) *
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder="e.g., 145.5"
                />
              </label>
              <label>
                Ripeness *
                <select
                  value={ripeness}
                  onChange={(e) => setRipeness(e.target.value)}
                >
                  <option value="Red ripe">Red ripe</option>
                  <option value="Turning">Turning</option>
                  <option value="Green">Green</option>
                  <option value="Overripe">Overripe</option>
                </select>
              </label>
              <label>
                Grade *
                <select
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                >
                  <option value="Grade A">Grade A (Marketable)</option>
                  <option value="Grade B">Grade B (Standard)</option>
                  <option value="Reject">Reject / Culled</option>
                </select>
              </label>
              <label>
                Harvest round
                <input
                  type="number"
                  min="1"
                  value={roundNum}
                  onChange={(e) => setRoundNum(e.target.value)}
                />
              </label>
              <label>
                Source / scale reference *
                <input
                  required
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                />
              </label>
            </div>
            <div className="actions">
              <button
                type="submit"
                className="button"
                disabled={saveHarvest.isPending}
              >
                <Plus size={15} />{" "}
                {saveHarvest.isPending ? "Saving…" : "Record harvest"}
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
              placeholder="Search batch, grade, or source…"
              aria-label="Search harvest records"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div
            className="fm-segmented"
            role="group"
            aria-label="Harvest verification filter"
          >
            {(["all", "verified", "pending"] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={statusFilter === st ? "is-active" : ""}
                onClick={() => setStatusFilter(st)}
              >
                {st[0].toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {harvestsQuery.isPending ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <Empty title="No harvest records yet">
            Record weigh-ins above or import verified harvest sheets from AI
            Yield &amp; ML Studio.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Batch</th>
                  <th>Weight (kg)</th>
                  <th>Ripeness</th>
                  <th>Grade</th>
                  <th>Round</th>
                  <th>Status</th>
                  {canVerify && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id}>
                    <td>{String(row.observed_on ?? "—")}</td>
                    <td>
                      <strong>
                        {batchMap.get(Number(row.batch_id)) ??
                          `Batch #${row.batch_id}`}
                      </strong>
                    </td>
                    <td>{Number(row.weight_kg ?? 0).toFixed(2)}</td>
                    <td>{String(row.ripeness ?? "—")}</td>
                    <td>{String(row.grade ?? "—")}</td>
                    <td>{row.round != null ? `#${row.round}` : "—"}</td>
                    <td>
                      <StatusBadge
                        status={row.verified ? "verified" : "pending"}
                      />
                    </td>
                    {canVerify && (
                      <td className="row-actions">
                        {!row.verified && (
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            disabled={verifyMutation.isPending}
                            onClick={() => verifyMutation.mutate(row.id)}
                          >
                            Verify
                          </button>
                        )}
                      </td>
                    )}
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
