import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Database,
  Download,
  Sparkles,
  TrendingUp,
  Upload,
} from "lucide-react";
import { api, post, type RecordRow, type User } from "../../services/api";
import { Empty, ErrorMessage, Loading } from "../../components/glass/Feedback";
import { StatusBadge } from "../../components/glass/StatusBadge";
import { DataChart } from "../AsyncChart";
import { Import, Training } from "../Workflows";
import {
  AdminKpiCard,
  AdminPageHeader,
  AdminSegmented,
} from "../admin/AdminPrimitives";

type ReadinessResponse = {
  total_batches: number;
  batches_with_dates: number;
  weather_days: number;
  observations_count: number;
  quality_records_count: number;
  verified_harvests_count: number;
  unverified_harvests_count: number;
  validated_datasets_count: number;
  validated_models_count: number;
  predictions_count: number;
  seed: number;
  training_ready: boolean;
};

type HarvestImportResult = {
  id: number;
  sha256: string;
  total_rows: number;
  inserted: number;
  skipped: number;
  errors: string[];
};

const TARGET_LABELS: Record<string, string> = {
  first_harvest_kg: "First harvest weight (kg)",
  second_harvest_kg: "Second harvest weight (kg)",
  cumulative_kg: "Cumulative harvest weight (kg)",
  harvest_start_dat: "Harvest start (DAT)",
  yield_per_plant: "Yield per plant (kg)",
  yield_per_hectare: "Yield per hectare (t)",
  marketable_kg: "Marketable weight (kg)",
};

function downloadHarvestTemplate() {
  const csv = [
    "batch_code,observed_on,weight_kg,ripeness,grade,round,source,verified",
    "Z01-A01,2026-10-15,142.5,Red ripe,Grade A,1,Weighbridge Sheet #1,true",
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "yieldlab-verified-harvest-template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function AiYieldStudioPage({ user }: { user: User }) {
  const client = useQueryClient();
  const [tab, setTab] = useState<
    "ingest" | "training" | "evaluation" | "forecast"
  >("ingest");

  // Harvest upload state
  const [farmId, setFarmId] = useState("");
  const [harvestFile, setHarvestFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<HarvestImportResult | null>(
    null,
  );

  // Forecast runner state
  const [forecastMode, setForecastMode] = useState<"pre" | "in">("in");
  const [batchId, setBatchId] = useState("");
  const [target, setTarget] = useState("cumulative_kg");
  const [cutoffDat, setCutoffDat] = useState("45");
  const [forecastResult, setForecastResult] = useState<{
    id: number;
    value: number;
    unit: string;
    cutoff: string;
    interval?: { lower: number; upper: number; coverage: number } | null;
  } | null>(null);
  const [toast, setToast] = useState("");

  const readinessQuery = useQuery({
    queryKey: ["ml-readiness"],
    queryFn: () => api<ReadinessResponse>("/ml/readiness"),
  });
  const farmsQuery = useQuery({
    queryKey: ["ops-farms"],
    queryFn: () => api<{ id: number; name: string }[]>("/farms?limit=200"),
  });
  const batchesQuery = useQuery({
    queryKey: ["ml-batches"],
    queryFn: () =>
      api<
        {
          id: number;
          code: string;
          zone_name?: string;
          block_name?: string;
        }[]
      >("/batches?limit=300"),
  });
  const experimentsQuery = useQuery({
    queryKey: ["ml-experiments"],
    queryFn: () => api<RecordRow[]>("/experiments?limit=100"),
    enabled: tab === "evaluation",
  });
  const modelsQuery = useQuery({
    queryKey: ["ml-models"],
    queryFn: () => api<RecordRow[]>("/models?limit=100"),
    enabled: tab === "evaluation" || tab === "forecast",
  });
  const predictionsQuery = useQuery({
    queryKey: ["ml-predictions"],
    queryFn: () => api<RecordRow[]>("/predictions?limit=100"),
    enabled: tab === "forecast",
  });

  const harvestImport = useMutation({
    mutationFn: () => {
      if (!farmId || !harvestFile)
        throw new Error("Select a farm and a CSV/XLSX harvest file.");
      const body = new FormData();
      body.set("farm_id", farmId);
      body.set("file", harvestFile);
      return post<HarvestImportResult>("/harvests/import", body);
    },
    onSuccess: (res) => {
      setImportResult(res);
      setHarvestFile(null);
      void client.invalidateQueries({ queryKey: ["ml-readiness"] });
      void client.invalidateQueries({ queryKey: ["ops-harvests"] });
      setToast(
        `Harvest import finished: ${res.inserted} inserted, ${res.skipped} skipped.`,
      );
    },
  });

  const modelAction = useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: number;
      action: "register" | "retire";
    }) => post(`/models/${id}/${action}`),
    onSuccess: (_d, vars) => {
      void client.invalidateQueries({ queryKey: ["ml-models"] });
      void client.invalidateQueries({ queryKey: ["ml-readiness"] });
      setToast(`Model #${vars.id} ${vars.action}ed.`);
    },
  });

  const runForecast = useMutation({
    mutationFn: () =>
      post<{
        id: number;
        value: number;
        unit: string;
        cutoff: string;
        interval?: { lower: number; upper: number; coverage: number } | null;
      }>("/predictions", {
        batch_id: Number(batchId),
        target,
        cutoff_dat: Number(cutoffDat),
      }),
    onSuccess: (res) => {
      setForecastResult(res);
      void client.invalidateQueries({ queryKey: ["ml-predictions"] });
      void client.invalidateQueries({ queryKey: ["ml-readiness"] });
    },
  });

  const readiness = readinessQuery.data;
  const experiments = experimentsQuery.data ?? [];
  const models = modelsQuery.data ?? [];
  const predictions = predictionsQuery.data ?? [];

  const evalChartOption = useMemo(() => {
    const valid = experiments.filter((e) => {
      const m = e.metrics as Record<string, unknown> | undefined;
      return m && typeof m.mae === "number";
    });
    if (valid.length === 0) return null;
    return {
      tooltip: { trigger: "axis" },
      xAxis: {
        type: "category",
        data: valid.map((e) => {
          const meta = (e.metadata as Record<string, unknown>) ?? {};
          return String(meta.algorithm ?? `Exp #${e.id}`);
        }),
      },
      yAxis: { type: "value", name: "MAE" },
      series: [
        {
          name: "Out-of-sample MAE",
          type: "bar",
          data: valid.map((e) =>
            Number(
              ((e.metrics as Record<string, unknown>)?.mae as number) ?? 0,
            ),
          ),
          itemStyle: { color: "#2b6340", borderRadius: [8, 8, 0, 0] },
        },
      ],
    };
  }, [experiments]);

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="AI YIELD INTELLIGENCE · SEED 17"
        title="AI Yield & ML Studio"
        description="Ingest verified harvest labels with SHA-256 provenance, train reproducible models (seed 17), evaluate out-of-sample accuracy, and generate cutoff-aware yield forecasts."
      />

      {readinessQuery.isPending ? (
        <Loading />
      ) : readinessQuery.isError ? (
        <ErrorMessage error={readinessQuery.error} />
      ) : readiness ? (
        <>
          <div className="adm-kpi-grid">
            <AdminKpiCard
              label="Planting Batches"
              value={readiness.batches_with_dates}
              hint={`${readiness.total_batches} total · ${readiness.weather_days} weather days`}
              icon={<Database size={16} />}
            />
            <AdminKpiCard
              label="Verified Harvests"
              value={readiness.verified_harvests_count}
              hint={`${readiness.unverified_harvests_count} pending verification`}
              icon={
                readiness.verified_harvests_count > 0 ? (
                  <CheckCircle2 size={16} />
                ) : (
                  <AlertTriangle size={16} />
                )
              }
              tone={readiness.verified_harvests_count > 0 ? "green" : "amber"}
            />
            <AdminKpiCard
              label="Validated Models"
              value={readiness.validated_models_count}
              hint={`${readiness.validated_datasets_count} approved datasets`}
              icon={<TrendingUp size={16} />}
              tone="blue"
            />
            <AdminKpiCard
              label="Saved Forecasts"
              value={readiness.predictions_count}
              hint={`Reproducible seed ${readiness.seed}`}
              icon={<BrainCircuit size={16} />}
            />
          </div>

          {!readiness.training_ready && (
            <section className="glass panel ml-readiness-banner" role="status">
              <AlertTriangle size={20} aria-hidden="true" />
              <div>
                <strong>
                  AI model training is awaiting verified harvest labels
                </strong>
                <p>
                  YieldLab never substitutes missing harvest targets with zero
                  or publishes unsupported forecasts. Upload a verified harvest
                  CSV/Excel sheet below (or approve a research matrix) to unlock
                  reproducible seed-17 training and cutoff-aware predictions.
                </p>
              </div>
            </section>
          )}
        </>
      ) : null}

      <AdminSegmented
        idPrefix="ml-studio-tab"
        label="AI studio workflow"
        value={tab}
        onChange={setTab}
        options={[
          { value: "ingest", label: "1. Harvest & Matrix Ingestion" },
          { value: "training", label: "2. Model Training" },
          { value: "evaluation", label: "3. Model Evaluation" },
          { value: "forecast", label: "4. Yield Forecasts" },
        ]}
      />

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {tab === "ingest" && (
        <div className="adm-page">
          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Verified Harvest Bulk Upload (SHA-256 Verified)</h2>
                <p>
                  Upload observed harvest weights mapped to existing batch
                  codes. Missing or negative weights are rejected — never
                  replaced with zero.
                </p>
              </div>
              <button
                type="button"
                className="button secondary"
                onClick={downloadHarvestTemplate}
              >
                <Download size={15} /> CSV Template
              </button>
            </div>
            <form
              className="fm-form"
              onSubmit={(e) => {
                e.preventDefault();
                setToast("");
                harvestImport.mutate();
              }}
            >
              <div className="form-grid fm-grid-2">
                <label>
                  Farm *
                  <select
                    required
                    value={farmId}
                    onChange={(e) => setFarmId(e.target.value)}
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
                  Harvest workbook (.csv or .xlsx) *
                  <input
                    type="file"
                    accept=".csv,.xlsx"
                    required
                    onChange={(e) =>
                      setHarvestFile(e.target.files?.[0] ?? null)
                    }
                  />
                </label>
              </div>
              <div className="actions">
                <button
                  type="submit"
                  className="button"
                  disabled={harvestImport.isPending}
                >
                  <Upload size={15} />{" "}
                  {harvestImport.isPending
                    ? "Hashing & importing…"
                    : "Hash & import harvests"}
                </button>
              </div>
            </form>
            {harvestImport.isError && (
              <ErrorMessage error={harvestImport.error} />
            )}
            {importResult && (
              <div className="fm-subpanel" style={{ marginTop: 14 }}>
                <strong>
                  SHA-256: <code>{importResult.sha256.slice(0, 24)}…</code> ·{" "}
                  {importResult.inserted} inserted · {importResult.skipped}{" "}
                  skipped
                </strong>
                {importResult.errors.length > 0 && (
                  <ul className="fm-simple-list">
                    {importResult.errors.slice(0, 8).map((msg, i) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          <Import user={user} />
        </div>
      )}

      {tab === "training" && <Training user={user} />}

      {tab === "evaluation" && (
        <div className="adm-page">
          {evalChartOption && (
            <section className="glass panel">
              <div className="panel-heading">
                <div>
                  <h2>Out-of-sample MAE comparison</h2>
                  <p>Lower MAE indicates higher yield prediction accuracy.</p>
                </div>
              </div>
              <DataChart
                label="Out-of-sample MAE comparison"
                option={evalChartOption}
              />
            </section>
          )}

          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Experiment Evaluation Metrics</h2>
                <p>
                  Only out-of-sample evaluated models can be registered for live
                  forecasting.
                </p>
              </div>
            </div>
            {experimentsQuery.isPending ? (
              <Loading />
            ) : experiments.length === 0 ? (
              <Empty title="No model experiments evaluated yet">
                Train a model on an agronomist-approved dataset to compare MAE,
                RMSE, R², and conformal interval coverage here.
              </Empty>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Experiment</th>
                      <th>Algorithm</th>
                      <th>MAE</th>
                      <th>RMSE</th>
                      <th>R²</th>
                      <th>Test rows</th>
                    </tr>
                  </thead>
                  <tbody>
                    {experiments.map((exp) => {
                      const m = (exp.metrics as Record<string, unknown>) ?? {};
                      const meta =
                        (exp.metadata as Record<string, unknown>) ?? {};
                      return (
                        <tr key={exp.id}>
                          <td>#{exp.id}</td>
                          <td>
                            <strong>{String(meta.algorithm ?? "—")}</strong>
                          </td>
                          <td>
                            {typeof m.mae === "number" ? m.mae.toFixed(3) : "—"}
                          </td>
                          <td>
                            {typeof m.rmse === "number"
                              ? m.rmse.toFixed(3)
                              : "—"}
                          </td>
                          <td>
                            {typeof m.r2 === "number" ? m.r2.toFixed(3) : "—"}
                          </td>
                          <td>{String(meta.test_rows ?? "—")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Model Registry</h2>
                <p>Promote validated models or retire older artifacts.</p>
              </div>
            </div>
            {modelAction.isError && <ErrorMessage error={modelAction.error} />}
            {modelsQuery.isPending ? (
              <Loading />
            ) : models.length === 0 ? (
              <Empty title="No registered models yet" />
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>Target</th>
                      <th>Cutoff</th>
                      <th>State</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {models.map((mod) => (
                      <tr key={mod.id}>
                        <td>
                          <strong>Model #{mod.id}</strong>
                        </td>
                        <td>
                          {TARGET_LABELS[String(mod.target)] ??
                            String(mod.target)}
                        </td>
                        <td>{String(mod.cutoff_dat)} DAT</td>
                        <td>
                          <StatusBadge status={String(mod.state)} />
                        </td>
                        <td className="row-actions">
                          {mod.state !== "validated" && (
                            <button
                              type="button"
                              className="button btn-sm"
                              disabled={modelAction.isPending}
                              onClick={() =>
                                modelAction.mutate({
                                  id: mod.id,
                                  action: "register",
                                })
                              }
                            >
                              Register
                            </button>
                          )}
                          {mod.state !== "retired" && (
                            <button
                              type="button"
                              className="button secondary btn-sm"
                              disabled={modelAction.isPending}
                              onClick={() =>
                                modelAction.mutate({
                                  id: mod.id,
                                  action: "retire",
                                })
                              }
                            >
                              Retire
                            </button>
                          )}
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

      {tab === "forecast" && (
        <div className="adm-page">
          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Cutoff-Aware Yield Forecast</h2>
                <p>
                  Uses only observations and weather available on or before the
                  forecast cutoff date (zero future leakage).
                </p>
              </div>
              <div
                className="fm-segmented"
                role="group"
                aria-label="Forecast mode"
              >
                <button
                  type="button"
                  className={forecastMode === "pre" ? "is-active" : ""}
                  onClick={() => {
                    setForecastMode("pre");
                    setCutoffDat("-7");
                  }}
                >
                  Pre-season
                </button>
                <button
                  type="button"
                  className={forecastMode === "in" ? "is-active" : ""}
                  onClick={() => {
                    setForecastMode("in");
                    setCutoffDat("45");
                  }}
                >
                  In-season
                </button>
              </div>
            </div>

            <form
              className="fm-form"
              onSubmit={(e) => {
                e.preventDefault();
                setForecastResult(null);
                runForecast.mutate();
              }}
            >
              <div className="form-grid">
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
                        {b.block_name ? ` / ${b.block_name}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Target *
                  <select
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  >
                    {Object.entries(TARGET_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Cutoff (DAT) *
                  <input
                    type="number"
                    min="-365"
                    max="365"
                    required
                    value={cutoffDat}
                    onChange={(e) => setCutoffDat(e.target.value)}
                  />
                </label>
              </div>
              <div className="actions">
                <button
                  type="submit"
                  className="button"
                  disabled={runForecast.isPending}
                >
                  <Sparkles size={15} />{" "}
                  {runForecast.isPending
                    ? "Running forecast…"
                    : "Generate forecast"}
                </button>
              </div>
            </form>

            {runForecast.isError && <ErrorMessage error={runForecast.error} />}
            {forecastResult && (
              <div className="prediction-result fm-subpanel">
                <span>
                  Forecast cutoff: <strong>{forecastResult.cutoff}</strong>
                </span>
                <strong>
                  {forecastResult.value.toFixed(2)} {forecastResult.unit}
                </strong>
                {forecastResult.interval && (
                  <small>
                    {Math.round(forecastResult.interval.coverage * 100)}%
                    conformal interval:{" "}
                    {forecastResult.interval.lower.toFixed(2)} –{" "}
                    {forecastResult.interval.upper.toFixed(2)}{" "}
                    {forecastResult.unit}
                  </small>
                )}
              </div>
            )}
          </section>

          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Forecast History</h2>
                <p>Published predictions recorded by validated models.</p>
              </div>
            </div>
            {predictionsQuery.isPending ? (
              <Loading />
            ) : predictions.length === 0 ? (
              <Empty title="No forecasts generated yet">
                Once a validated model is registered, generate pre-season or
                in-season forecasts above.
              </Empty>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Batch</th>
                      <th>Model</th>
                      <th>Cutoff</th>
                      <th>Forecast</th>
                    </tr>
                  </thead>
                  <tbody>
                    {predictions.map((p) => (
                      <tr key={p.id}>
                        <td>#{p.id}</td>
                        <td>Batch #{String(p.batch_id)}</td>
                        <td>Model #{String(p.model_id)}</td>
                        <td>{String(p.cutoff)}</td>
                        <td>
                          <strong>
                            {Number(p.value ?? 0).toFixed(2)} {String(p.unit)}
                          </strong>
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
    </div>
  );
}
