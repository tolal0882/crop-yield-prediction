import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardCheck, Plus, ShieldCheck } from "lucide-react";
import { api, post, type RecordRow, type User } from "../../services/api";
import { Empty, ErrorMessage, Loading } from "../../components/glass/Feedback";
import { StatusBadge } from "../../components/glass/StatusBadge";
import {
  AdminKpiCard,
  AdminPageHeader,
  AdminSegmented,
} from "../admin/AdminPrimitives";

type QaqcConfig = {
  stage_guidelines?: {
    stage: string;
    parameter: string;
    green: string;
    yellow: string;
    red: string;
  }[];
};

type FarmOpt = { id: number; name: string };
type BatchOpt = { id: number; code: string; zone_name?: string };
type StageOpt = { id: number; name: string; sequence: number };

export function AgronomistWorkspace({ user }: { user: User }) {
  const client = useQueryClient();
  const [tab, setTab] = useState<"qaqc" | "harvests" | "datasets">("qaqc");
  const [farmId, setFarmId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [stageId, setStageId] = useState("");
  const [observedOn, setObservedOn] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [qcStatus, setQcStatus] = useState("GREEN");
  const [notes, setNotes] = useState("");
  const [toast, setToast] = useState("");

  const guidelinesQuery = useQuery({
    queryKey: ["ops-qaqc-guidelines"],
    queryFn: () => api<QaqcConfig>("/operations/qaqc-guidelines"),
  });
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
  const qcQuery = useQuery({
    queryKey: ["ops-qc-records"],
    queryFn: () => api<RecordRow[]>("/quality-records?limit=100"),
  });
  const harvestsQuery = useQuery({
    queryKey: ["ops-harvests"],
    queryFn: () => api<RecordRow[]>("/harvests?limit=200"),
  });
  const datasetsQuery = useQuery({
    queryKey: ["ops-datasets"],
    queryFn: () => api<RecordRow[]>("/datasets?limit=100"),
  });

  const saveQc = useMutation({
    mutationFn: () =>
      post("/quality-records", {
        farm_id: Number(farmId),
        batch_id: Number(batchId),
        stage_id: stageId ? Number(stageId) : null,
        observed_on: observedOn,
        available_on: observedOn,
        source: `Agronomist QA/QC (${user.name})`,
        status: qcStatus,
        notes: notes.trim() || `${qcStatus} stage inspection`,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["ops-qc-records"] });
      setNotes("");
      setToast("QA/QC inspection logged.");
    },
  });

  const verifyHarvest = useMutation({
    mutationFn: (id: number) => post(`/harvests/${id}/verify`),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["ops-harvests"] });
      void client.invalidateQueries({ queryKey: ["ml-readiness"] });
      setToast("Harvest verified.");
    },
  });

  const approveDataset = useMutation({
    mutationFn: (id: number) => post(`/datasets/${id}/approve`),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["ops-datasets"] });
      void client.invalidateQueries({ queryKey: ["ml-readiness"] });
      setToast("Research dataset approved for model training.");
    },
  });

  const guidelines = guidelinesQuery.data?.stage_guidelines ?? [];
  const pendingHarvests = (harvestsQuery.data ?? []).filter((h) => !h.verified);
  const pendingDatasets = (datasetsQuery.data ?? []).filter(
    (d) => d.status === "pending_review",
  );
  const err = saveQc.error || verifyHarvest.error || approveDataset.error;

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="AGRONOMIC REVIEW"
        title="QA/QC & Verification"
        description="Inspect growth stages against GREEN / YELLOW / RED standards and approve harvest labels and research datasets."
      />

      <div className="adm-kpi-grid">
        <AdminKpiCard
          label="Stage Standards"
          value={guidelines.length}
          hint="Configured QC benchmarks"
          icon={<ClipboardCheck size={16} />}
        />
        <AdminKpiCard
          label="QC Inspections"
          value={qcQuery.data?.length ?? 0}
          hint="Recorded evaluations"
          icon={<ShieldCheck size={16} />}
          tone="blue"
        />
        <AdminKpiCard
          label="Unverified Harvests"
          value={pendingHarvests.length}
          hint="Awaiting review"
          icon={<CheckCircle2 size={16} />}
          tone={pendingHarvests.length > 0 ? "amber" : "green"}
        />
        <AdminKpiCard
          label="Pending Datasets"
          value={pendingDatasets.length}
          hint="Awaiting training sign-off"
          icon={<CheckCircle2 size={16} />}
          tone={pendingDatasets.length > 0 ? "amber" : "green"}
        />
      </div>

      <AdminSegmented
        idPrefix="ops-agro-tab"
        label="Agronomist workflow"
        value={tab}
        onChange={setTab}
        options={[
          { value: "qaqc", label: "QA/QC Inspections" },
          {
            value: "harvests",
            label: `Harvest Review (${pendingHarvests.length})`,
          },
          {
            value: "datasets",
            label: `Dataset Approvals (${pendingDatasets.length})`,
          },
        ]}
      />

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {err && <ErrorMessage error={err} />}

      {tab === "qaqc" && (
        <>
          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Log QA/QC inspection</h2>
                <p>
                  Classify batch stage status as GREEN, YELLOW, or RED with
                  field notes.
                </p>
              </div>
            </div>
            <form
              className="fm-form"
              onSubmit={(e) => {
                e.preventDefault();
                setToast("");
                saveQc.mutate();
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
                    {(batchesQuery.data ?? []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code}
                        {b.zone_name ? ` · ${b.zone_name}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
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
                  Inspection date *
                  <input
                    type="date"
                    required
                    value={observedOn}
                    onChange={(e) => setObservedOn(e.target.value)}
                  />
                </label>
                <label>
                  QC rating *
                  <select
                    value={qcStatus}
                    onChange={(e) => setQcStatus(e.target.value)}
                  >
                    <option value="GREEN">GREEN (On target)</option>
                    <option value="YELLOW">YELLOW (Monitor / stress)</option>
                    <option value="RED">RED (Action required)</option>
                  </select>
                </label>
                <label>
                  Notes
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Uniformity, survival, or flowering observations…"
                  />
                </label>
              </div>
              <div className="actions">
                <button
                  type="submit"
                  className="button"
                  disabled={saveQc.isPending}
                >
                  <Plus size={15} /> Log inspection
                </button>
              </div>
            </form>
          </section>

          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Reference QA/QC Stage Guidelines</h2>
                <p>
                  Live standards from QA_QC-Management.xlsx for field reference.
                </p>
              </div>
            </div>
            {guidelines.length === 0 ? (
              <Empty title="No stage guidelines configured" />
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Stage</th>
                      <th>Parameter</th>
                      <th>GREEN</th>
                      <th>YELLOW</th>
                      <th>RED</th>
                    </tr>
                  </thead>
                  <tbody>
                    {guidelines.map((g, idx) => (
                      <tr key={`${g.stage}-${g.parameter}-${idx}`}>
                        <td>
                          <strong>{g.stage}</strong>
                        </td>
                        <td>{g.parameter}</td>
                        <td>{g.green}</td>
                        <td>{g.yellow}</td>
                        <td>{g.red}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {tab === "harvests" && (
        <section className="glass panel">
          <div className="panel-heading">
            <div>
              <h2>Unverified harvest records</h2>
              <p>Verify accurate weigh-ins to unlock AI yield training.</p>
            </div>
          </div>
          {harvestsQuery.isPending ? (
            <Loading />
          ) : pendingHarvests.length === 0 ? (
            <Empty title="All harvest records are verified" />
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Batch ID</th>
                    <th>Weight (kg)</th>
                    <th>Ripeness</th>
                    <th>Grade</th>
                    <th>Source</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingHarvests.map((h) => (
                    <tr key={h.id}>
                      <td>{String(h.observed_on ?? "—")}</td>
                      <td>#{String(h.batch_id)}</td>
                      <td>
                        <strong>{Number(h.weight_kg ?? 0).toFixed(2)}</strong>
                      </td>
                      <td>{String(h.ripeness ?? "—")}</td>
                      <td>{String(h.grade ?? "—")}</td>
                      <td>{String(h.source ?? "—")}</td>
                      <td>
                        <button
                          type="button"
                          className="button btn-sm"
                          disabled={verifyHarvest.isPending}
                          onClick={() => verifyHarvest.mutate(h.id)}
                        >
                          Verify
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "datasets" && (
        <section className="glass panel">
          <div className="panel-heading">
            <div>
              <h2>Pending research datasets</h2>
              <p>Approve validated cutoff matrices for model training.</p>
            </div>
          </div>
          {datasetsQuery.isPending ? (
            <Loading />
          ) : pendingDatasets.length === 0 ? (
            <Empty title="No datasets awaiting approval" />
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Dataset</th>
                    <th>Target</th>
                    <th>Cutoff (DAT)</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingDatasets.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <strong>{String(d.name)}</strong>
                      </td>
                      <td>{String(d.target)}</td>
                      <td>{String(d.cutoff_dat)} DAT</td>
                      <td>
                        <StatusBadge status={String(d.status)} />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="button btn-sm"
                          disabled={approveDataset.isPending}
                          onClick={() => approveDataset.mutate(d.id)}
                        >
                          Approve
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
