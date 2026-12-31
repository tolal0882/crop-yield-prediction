import { PageTitle } from "../components/glass/PageTitle";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  api,
  post,
  queryString,
  type RecordRow,
  type User,
} from "../services/api";
import { useWorkspace } from "../stores/workspace";
import { Empty, ErrorMessage, Loading } from "../components/glass/Feedback";
import { Choice, readable, useRecords } from "./Records";
import { DataChart } from "./AsyncChart";

const targets = {
  first_harvest_kg: "First harvest weight (kg)",
  second_harvest_kg: "Second harvest weight (kg)",
  cumulative_kg: "Cumulative harvest weight (kg)",
  harvest_start_dat: "Harvest start (DAT)",
  yield_per_plant: "Yield per plant (kg)",
  yield_per_hectare: "Yield per hectare (t)",
  marketable_kg: "Marketable weight (kg)",
};
const algorithms = {
  average: "Historical average",
  agricultural: "Agricultural baseline",
  linear: "Linear regression",
  ridge: "Ridge regression",
  random_forest: "Random forest",
  gradient_boosting: "Gradient boosting",
  xgboost: "XGBoost",
  ann: "Artificial neural network",
};
const targetOptions = Object.entries(targets).map(([value, label]) => (
  <option key={value} value={value}>
    {label}
  </option>
));

function permitted(user: User, grant: string) {
  return user.permissions.includes(grant);
}

export function Import({ user }: { user: User }) {
  const [farm, setFarm] = useState("");
  const [crop, setCrop] = useState("");
  const client = useQueryClient();
  const upload = useMutation({
    mutationFn: (body: FormData) => {
      body.set("farm_id", farm);
      body.set("crop_id", crop);
      return post<{ status: string; rows_accepted: number; issues: number }>(
        "/imports",
        body,
      );
    },
    onSuccess: () => {
      void client.invalidateQueries();
    },
  });
  return (
    <>
      <div className="page-heading">
        <div>
          <PageTitle>Dataset import</PageTitle>
          <p>Validate a cutoff-specific research matrix from CSV or Excel.</p>
        </div>
      </div>
      <section className="glass panel">
        {!permitted(user, "analyze") ? (
          <Empty title="Analyst access required" />
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              upload.mutate(new FormData(event.currentTarget));
            }}
          >
            <div className="form-grid">
              <label>
                Farm
                <Choice
                  label="Farm"
                  resource="farms"
                  value={farm}
                  change={setFarm}
                  required
                />
              </label>
              <label>
                Crop
                <Choice
                  label="Crop"
                  resource="crops"
                  value={crop}
                  change={setCrop}
                  required
                />
              </label>
              <label>
                Target<select name="target">{targetOptions}</select>
              </label>
              <label>
                Forecast cutoff (DAT)
                <input
                  type="number"
                  name="cutoff_dat"
                  min="-365"
                  max="365"
                  defaultValue="60"
                  required
                />
              </label>
              <label>
                Research file
                <input name="file" type="file" accept=".csv,.xlsx" required />
              </label>
            </div>
            <p className="muted">
              Use ISO dates and include the label provenance. An agronomist must
              review verified labels before training.
            </p>
            <button className="button" disabled={upload.isPending}>
              {upload.isPending ? "Validating…" : "Upload and validate"}
            </button>
            {upload.isError && <ErrorMessage error={upload.error} />}
            {upload.data && (
              <p role="status" className="toast">
                {readable(upload.data.status)} · {upload.data.rows_accepted}{" "}
                accepted · {upload.data.issues} issues
              </p>
            )}
          </form>
        )}
      </section>
    </>
  );
}

export function Training({ user }: { user: User }) {
  const datasets = useRecords("datasets");
  const crops = useRecords("crops");
  const [crop, setCrop] = useState("");
  const [target, setTarget] = useState("");
  const [algorithm, setAlgorithm] = useState("average");
  const client = useQueryClient();
  const request = useMutation({
    mutationFn: (fields: FormData) =>
      post("/jobs", {
        dataset_id: Number(fields.get("dataset")),
        algorithm,
        parameters: Object.fromEntries(
          [
            "epochs",
            "learning_rate",
            "batch_size",
            "patience",
            "trees",
            "alpha",
          ].flatMap((key) =>
            fields.has(key) ? [[key, Number(fields.get(key))]] : [],
          ),
        ),
      }),
    onSuccess: () => {
      void client.invalidateQueries();
    },
  });
  const selectable =
    datasets.data?.filter(
      (row) =>
        row.status === "validated" &&
        (!crop || String(row.crop_id) === crop) &&
        (!target || row.target === target),
    ) || [];
  const jobs = useQuery({
    queryKey: ["jobs-live"],
    queryFn: () => api<RecordRow[]>("/jobs?limit=12"),
    refetchInterval: 2500,
  });
  return (
    <>
      <div className="page-heading">
        <div>
          <PageTitle>Model training</PageTitle>
          <p>
            Run reproducible experiments on agronomist-reviewed dataset
            versions.
          </p>
        </div>
        <Link className="button secondary" to="/training/progress">
          Training history
        </Link>
      </div>
      <section className="glass panel">
        {!permitted(user, "analyze") ? (
          <Empty title="Analyst access required" />
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              request.mutate(new FormData(event.currentTarget));
            }}
          >
            <div className="form-grid">
              <label>
                Crop
                <select
                  value={crop}
                  onChange={(event) => setCrop(event.target.value)}
                >
                  <option value="">All crops</option>
                  {crops.data?.map((row) => (
                    <option key={row.id} value={row.id}>
                      {String(row.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Target
                <select
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                >
                  <option value="">All targets</option>
                  {targetOptions}
                </select>
              </label>
              <label>
                Dataset version
                <select name="dataset" required>
                  <option value="">Select…</option>
                  {selectable.map((row) => (
                    <option key={row.id} value={row.id}>
                      {String(row.name)} · {String(row.cutoff_dat)} DAT · #
                      {row.id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Model
                <select
                  value={algorithm}
                  onChange={(event) => setAlgorithm(event.target.value)}
                >
                  {Object.entries(algorithms).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {algorithm === "ann" && (
                <>
                  <label>
                    Epochs
                    <input
                      name="epochs"
                      type="number"
                      min="1"
                      max="300"
                      defaultValue="50"
                    />
                  </label>
                  <label>
                    Batch size
                    <input
                      name="batch_size"
                      type="number"
                      min="2"
                      max="256"
                      defaultValue="16"
                    />
                  </label>
                  <label>
                    Learning rate
                    <input
                      name="learning_rate"
                      type="number"
                      min=".00001"
                      max=".1"
                      step="any"
                      defaultValue=".001"
                    />
                  </label>
                  <label>
                    Patience
                    <input
                      name="patience"
                      type="number"
                      min="1"
                      max="50"
                      defaultValue="8"
                    />
                  </label>
                </>
              )}
              {["random_forest", "xgboost"].includes(algorithm) && (
                <label>
                  Trees
                  <input
                    name="trees"
                    type="number"
                    min="10"
                    max="500"
                    defaultValue="100"
                  />
                </label>
              )}
              {algorithm === "ridge" && (
                <label>
                  Alpha
                  <input
                    name="alpha"
                    type="number"
                    min=".00001"
                    max="100"
                    step="any"
                    defaultValue="1"
                  />
                </label>
              )}
            </div>
            {!datasets.isPending && !selectable.length && (
              <p className="status amber">
                Awaiting a validated dataset for the selected crop and target.
              </p>
            )}
            {request.isError && <ErrorMessage error={request.error} />}
            {request.isSuccess && (
              <p className="toast" role="status">
                Training job queued.
              </p>
            )}
            <button
              className="button"
              disabled={!selectable.length || request.isPending}
            >
              Start training
            </button>
          </form>
        )}
      </section>
      <section className="glass panel training-panel">
        <h2>Recent training jobs</h2>
        {jobs.isError && <ErrorMessage error={jobs.error} />}
        {jobs.isPending && <Loading />}
        {jobs.data?.length === 0 && <Empty title="No training jobs yet" />}
        {jobs.data?.map((job) => {
          const progress = job.progress as {
            message?: string;
            epoch?: number;
            history?: {
              epoch: number;
              training_loss: number;
              validation_loss: number;
            }[];
          };
          const elapsed = job.started_at
            ? Math.max(
                0,
                Math.round(
                  ((job.finished_at
                    ? new Date(String(job.finished_at) + "Z").getTime()
                    : Date.now()) -
                    new Date(String(job.started_at) + "Z").getTime()) /
                    1000,
                ),
              )
            : null;
          return (
            <article className="job" key={job.id}>
              <strong>
                #{job.id} · {String(job.algorithm)}
              </strong>
              <span className="status">{readable(String(job.status))}</span>
              {elapsed !== null && <span>{elapsed}s elapsed</span>}
              {progress.epoch && <span>Epoch {progress.epoch}</span>}
              {progress.message && <p>{progress.message}</p>}
              {!!progress.history?.length && (
                <DataChart
                  label="Training and validation loss"
                  option={{
                    tooltip: { trigger: "axis" },
                    legend: {},
                    xAxis: {
                      type: "category",
                      data: progress.history.map((row) => row.epoch),
                    },
                    yAxis: {},
                    series: [
                      {
                        name: "Training",
                        type: "line",
                        data: progress.history.map((row) => row.training_loss),
                      },
                      {
                        name: "Validation",
                        type: "line",
                        data: progress.history.map(
                          (row) => row.validation_loss,
                        ),
                      },
                    ],
                  }}
                />
              )}
            </article>
          );
        })}
      </section>
    </>
  );
}

export function Predictions({
  user,
  route,
  title,
}: {
  user: User;
  route: string;
  title: string;
}) {
  const [batch, setBatch] = useState("");
  const filters = useWorkspace((state) => state.filters);
  const selectedBatch = batch || filters.batch_id || "";
  const batches = useQuery({
    queryKey: ["prediction-batches", filters],
    queryFn: () => api<RecordRow[]>("/batches" + queryString(filters)),
  });
  const request = useMutation({
    mutationFn: (data: FormData) =>
      post<{
        value: number;
        unit: string;
        cutoff: string;
        interval: null | { lower: number; upper: number; coverage: number };
      }>("/predictions", {
        batch_id: Number(selectedBatch),
        target: data.get("target"),
        cutoff_dat: Number(data.get("cutoff")),
      }),
  });
  const pre = route.endsWith("pre-season");
  const timing = route.endsWith("timing");
  return (
    <>
      <div className="page-heading">
        <div>
          <PageTitle>{title}</PageTitle>
          <p>
            Forecasts are available only for registered models and matching
            forecast cutoffs.
          </p>
        </div>
      </div>
      <section className="glass panel">
        {!permitted(user, "predict") ? (
          <Empty title="Prediction access required" />
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              request.mutate(new FormData(event.currentTarget));
            }}
          >
            <div className="form-grid">
              <label>
                Planting batch
                <select
                  required
                  value={selectedBatch}
                  onChange={(event) => setBatch(event.target.value)}
                >
                  <option value="">Select…</option>
                  {batches.data?.map((row) => (
                    <option key={row.id} value={row.id}>
                      {String(row.code)} · {String(row.planted_on)} · #{row.id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Target
                <select
                  name="target"
                  defaultValue={
                    timing
                      ? "harvest_start_dat"
                      : filters.target || "cumulative_kg"
                  }
                >
                  {timing ? (
                    <option value="harvest_start_dat">
                      Harvest start (DAT)
                    </option>
                  ) : (
                    targetOptions
                  )}
                </select>
              </label>
              <label>
                Forecast cutoff (DAT)
                <select name="cutoff">
                  {(pre ? [-30, -14, -7, -1] : [30, 45, 60, 75]).map((day) => (
                    <option key={day} value={day}>
                      {day} DAT
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button className="button" disabled={request.isPending}>
              Run forecast
            </button>
            {request.isError && <ErrorMessage error={request.error} />}
          </form>
        )}
        {request.data && (
          <div className="prediction-result">
            <strong>
              {request.data.value.toFixed(2)} {request.data.unit}
            </strong>
            <p>Model forecast · {request.data.cutoff}</p>
            <p>
              {request.data.interval
                ? `${request.data.interval.coverage * 100}% interval: ${request.data.interval.lower.toFixed(2)}–${request.data.interval.upper.toFixed(2)} ${request.data.unit}`
                : "Calibrated interval unavailable."}
            </p>
          </div>
        )}
      </section>
    </>
  );
}

export function Analytics({ title, group }: { title: string; group: string }) {
  const filters = useWorkspace((state) => state.filters);
  const query = useQuery({
    queryKey: ["analytics", group, filters],
    queryFn: () =>
      api<{ label: string; kg: number; records: number }[]>(
        "/analytics/" + group + queryString(filters),
      ),
  });
  return (
    <>
      <div className="page-heading">
        <div>
          <PageTitle>{title}</PageTitle>
          <p>Reviewed harvest weight within the selected scope.</p>
        </div>
      </div>
      <section className="glass panel">
        {query.isPending ? (
          <Loading />
        ) : query.isError ? (
          <ErrorMessage error={query.error} />
        ) : query.data.length === 0 ? (
          <Empty title="No verified harvests in scope" />
        ) : (
          <>
            <DataChart
              label={title}
              option={{
                tooltip: { trigger: "axis" },
                grid: { left: 60, right: 24, bottom: 52 },
                xAxis: {
                  type: "category",
                  data: query.data.map((row) => row.label),
                  axisLabel: { rotate: 25 },
                },
                yAxis: { type: "value", name: "kg" },
                series: [
                  {
                    type: group === "date" ? "line" : "bar",
                    data: query.data.map((row) => row.kg),
                    itemStyle: { color: "#54865d" },
                  },
                ],
              }}
            />
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{readable(group)}</th>
                    <th>Weight (kg)</th>
                    <th>Records</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.map((row) => (
                    <tr key={row.label}>
                      <td>{row.label}</td>
                      <td>{row.kg.toFixed(2)}</td>
                      <td>{row.records}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}

export function WeatherImpact() {
  const filters = useWorkspace((state) => state.filters);
  const query = useQuery({
    queryKey: ["weather-association", filters],
    queryFn: () =>
      api<{ batch_id: number; day: string; kg: number; rainfall_mm: number }[]>(
        "/weather-association" + queryString(filters),
      ),
  });
  return (
    <>
      <div className="page-heading">
        <div>
          <PageTitle>Weather impact</PageTitle>
          <p>
            Explore same-day rainfall and verified harvest weights by planting
            batch.
          </p>
        </div>
      </div>
      <section className="glass panel">
        {query.isPending ? (
          <Loading />
        ) : query.isError ? (
          <ErrorMessage error={query.error} />
        ) : query.data.length === 0 ? (
          <Empty title="No matched weather and harvest records" />
        ) : (
          <>
            <DataChart
              label="Rainfall versus harvest weight"
              option={{
                tooltip: {},
                grid: { left: 64, bottom: 60 },
                xAxis: {
                  name: "Rainfall (mm)",
                  nameLocation: "middle",
                  nameGap: 32,
                },
                yAxis: { name: "Harvest weight (kg)" },
                series: [
                  {
                    type: "scatter",
                    data: query.data.map((row) => [row.rainfall_mm, row.kg]),
                  },
                ],
              }}
            />
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Batch</th>
                    <th>Day</th>
                    <th>Rainfall (mm)</th>
                    <th>Weight (kg)</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.map((row) => (
                    <tr key={row.batch_id + row.day}>
                      <td>{row.batch_id}</td>
                      <td>{row.day}</td>
                      <td>{row.rainfall_mm}</td>
                      <td>{row.kg.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}
