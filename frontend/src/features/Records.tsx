import { PageTitle } from "../components/glass/PageTitle";
import { lazy, Suspense, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus } from "lucide-react";
import {
  api,
  post,
  queryString,
  type RecordRow,
  type User,
} from "../services/api";
import { useWorkspace } from "../stores/workspace";
import { Empty, ErrorMessage, Loading } from "../components/glass/Feedback";
import type { Page } from "./catalog";
import { DataChart } from "./AsyncChart";

const FarmMap = lazy(() => import("../components/maps/FarmMap"));
const hidden = new Set(["created_at", "artifact"]);
const PAGE_SIZE = 25;

export const readable = (key: string) =>
  key.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const display = (value: unknown) =>
  value == null
    ? "—"
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

const units: Record<string, string> = {
  weight_kg: "kg",
  area_ha: "ha",
  minimum_c: "°C",
  maximum_c: "°C",
  rainfall_mm: "mm",
};

export const grants: Record<string, string> = {
  farms: "admin",
  locations: "admin",
  crops: "admin",
  varieties: "admin",
  stages: "admin",
  users: "admin",
  "role-permissions": "admin",
  "farm-access": "admin",
  settings: "admin",
  zones: "farm",
  blocks: "farm",
  cycles: "farm",
  batches: "farm",
  reports: "farm",
  harvests: "farm",
  observations: "observe",
  "quality-records": "observe",
  weather: "observe",
  soil: "observe",
  recommendations: "review",
  alerts: "review",
};

export function useRecords(resource: string, enabled = true) {
  return useQuery({
    queryKey: ["options", resource],
    queryFn: () => api<RecordRow[]>("/" + resource + "?limit=500"),
    enabled,
    staleTime: 15_000,
  });
}

const links: Record<string, string> = {
  farm_id: "farms",
  location_id: "locations",
  crop_id: "crops",
  variety_id: "varieties",
  stage_id: "stages",
  zone_id: "zones",
  block_id: "blocks",
  batch_id: "batches",
  cycle_id: "cycles",
  role_id: "roles",
  permission_id: "permissions",
  user_id: "users",
};

export function Choice({
  resource,
  value,
  change,
  label,
  required,
}: {
  resource: string;
  value: string;
  change: (value: string) => void;
  label: string;
  required?: boolean;
}) {
  const records = useRecords(resource);
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => change(event.target.value)}
      required={required}
    >
      <option value="">{required ? "Select…" : "All"}</option>
      {records.data?.map((row) => (
        <option key={row.id} value={row.id}>
          {String(row.name || row.code || row.province || row.email || row.id)}{" "}
          · {row.id}
        </option>
      ))}
    </select>
  );
}

type Field = { type?: string; format?: string; anyOf?: Field[] };
type Schema = { properties: Record<string, Field>; required?: string[] };

function RecordForm({
  resource,
  existing,
  close,
}: {
  resource: string;
  existing?: RecordRow;
  close: () => void;
}) {
  const client = useQueryClient();
  const config = useQuery({
    queryKey: ["record-schema", resource, !!existing],
    queryFn: () =>
      api<Schema>("/record-schema/" + resource + "?editing=" + !!existing),
  });
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(existing ?? {}).map(([key, value]) => [
        key,
        value == null ? "" : display(value),
      ]),
    ),
  );
  const save = useMutation({
    mutationFn: async () => {
      const data = Object.fromEntries(
        Object.entries(config.data!.properties).flatMap(([key, field]) => {
          const type = field.type || field.anyOf?.[0]?.type;
          const value = values[key] ?? "";
          if (!value && !config.data?.required?.includes(key)) return [];
          return [
            [
              key,
              type === "integer" || type === "number"
                ? Number(value)
                : type === "object"
                  ? JSON.parse(value)
                  : type === "boolean"
                    ? value === "true"
                    : value,
            ],
          ];
        }),
      );
      return api("/" + resource + (existing ? "/" + existing.id : ""), {
        method: existing ? "PUT" : "POST",
        body: JSON.stringify(data),
      });
    },
    onSuccess: () => {
      void client.invalidateQueries();
      close();
    },
  });
  if (config.isPending) return <Loading />;
  if (config.isError) return <ErrorMessage error={config.error} />;
  return (
    <form
      className="record-form"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <div className="form-grid">
        {Object.entries(config.data.properties).map(([key, field]) => {
          const type = field.type || field.anyOf?.[0]?.type;
          const format = field.format || field.anyOf?.[0]?.format;
          const required = config.data.required?.includes(key);
          const value = values[key] ?? "";
          const change = (value: string) =>
            setValues((old) => ({ ...old, [key]: value }));
          return (
            <label key={key}>
              {readable(key)} {units[key] && <small>({units[key]})</small>}
              {links[key] ? (
                <Choice
                  label={readable(key)}
                  resource={links[key]}
                  value={value}
                  change={change}
                  required={required}
                />
              ) : type === "boolean" ? (
                <select
                  required={required}
                  value={value}
                  onChange={(e) => change(e.target.value)}
                >
                  <option value="">Select…</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              ) : type === "object" ? (
                <textarea
                  required={required}
                  value={value}
                  onChange={(e) => change(e.target.value)}
                  placeholder='{"measurement": 0}'
                />
              ) : (
                <input
                  required={required}
                  value={value}
                  onChange={(e) => change(e.target.value)}
                  type={
                    key === "password"
                      ? "password"
                      : format === "date"
                        ? "date"
                        : type === "number" || type === "integer"
                          ? "number"
                          : "text"
                  }
                  step={type === "number" ? "any" : undefined}
                />
              )}
            </label>
          );
        })}
      </div>
      {save.isError && <ErrorMessage error={save.error} />}
      <div className="actions">
        <button type="button" className="button secondary" onClick={close}>
          Cancel
        </button>
        <button className="button" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save record"}
        </button>
      </div>
    </form>
  );
}

function ExperimentDetails({
  row,
  uncertainty,
}: {
  row: RecordRow;
  uncertainty: boolean;
}) {
  const data = row.metadata as {
    actual: number[];
    predicted: number[];
    residuals: number[];
    groups: unknown;
    importance: Record<string, number>;
    history: {
      epoch: number;
      training_loss: number;
      validation_loss: number;
    }[];
    interval_radius: number | null;
    nominal_coverage: number | null;
  };
  if (uncertainty)
    return (
      <p>
        {data.interval_radius === null
          ? "Too few independent calibration groups for a calibrated interval."
          : "Nominal coverage " +
            data.nominal_coverage! * 100 +
            "% · radius " +
            data.interval_radius.toFixed(2)}
      </p>
    );
  return (
    <details>
      <summary>Evaluation plots</summary>
      <div className="dashboard-lower">
        <DataChart
          label="Actual versus predicted values"
          option={{
            tooltip: {},
            xAxis: { name: "Actual" },
            yAxis: { name: "Predicted" },
            series: [
              {
                type: "scatter",
                data: data.actual.map((n, i) => [n, data.predicted[i]]),
              },
            ],
          }}
        />
        <DataChart
          label="Residuals versus predicted values"
          option={{
            tooltip: {},
            xAxis: { name: "Predicted" },
            yAxis: { name: "Residual" },
            series: [
              {
                type: "scatter",
                data: data.predicted.map((n, i) => [n, data.residuals[i]]),
              },
            ],
          }}
        />
      </div>
      {data.history.length > 0 && (
        <DataChart
          label="Training and validation loss"
          option={{
            tooltip: { trigger: "axis" },
            legend: {},
            xAxis: {
              type: "category",
              data: data.history.map((entry) => entry.epoch),
            },
            yAxis: {},
            series: [
              {
                name: "Training",
                type: "line",
                data: data.history.map((entry) => entry.training_loss),
              },
              {
                name: "Validation",
                type: "line",
                data: data.history.map((entry) => entry.validation_loss),
              },
            ],
          }}
        />
      )}
      <p>Group metrics: {display(data.groups)}</p>
      {Object.keys(data.importance).length > 0 && (
        <p>Feature importance: {display(data.importance)}</p>
      )}
    </details>
  );
}

export function Records({ page, user }: { page: Page; user: User }) {
  const resource = page.resource!;
  const filters = useWorkspace((state) => state.filters);
  const [offset, setOffset] = useState(0);
  const [editor, setEditor] = useState<RecordRow | "new" | null>(null);
  const client = useQueryClient();
  useEffect(() => {
    setOffset(0);
  }, [filters]);
  const parameters = {
    ...filters,
    offset: String(offset),
    limit: String(PAGE_SIZE),
    ...(resource === "reports" ? { kind: page.route.split("/").at(-1)! } : {}),
  };
  const query = useQuery({
    queryKey: [resource, parameters],
    queryFn: () => api<RecordRow[]>("/" + resource + queryString(parameters)),
    refetchInterval: resource === "jobs" ? 2500 : false,
  });
  const action = useMutation({
    mutationFn: async ({
      url,
      download,
      body,
    }: {
      url: string;
      download?: boolean;
      body?: unknown;
    }) => {
      if (!download) return post(url, body);
      const rows = await api<unknown>(url);
      const blob = new Blob([JSON.stringify(rows, null, 2)], {
        type: "application/json",
      });
      const object = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = object;
      anchor.download = "yieldlab-dataset.json";
      anchor.click();
      URL.revokeObjectURL(object);
    },
    onSuccess: () => {
      void client.invalidateQueries();
    },
  });
  const rows = query.data ?? [];
  const columns = Array.from(
    new Set(rows.flatMap((row) => Object.keys(row))),
  ).filter((key) => !hidden.has(key));
  const canEdit = user.permissions.includes(grants[resource]);
  function actions(row: RecordRow) {
    if (resource === "datasets")
      return (
        <>
          {row.status === "pending_review" &&
            user.permissions.includes("review") && (
              <button
                className="button secondary"
                onClick={() =>
                  action.mutate({ url: "/datasets/" + row.id + "/approve" })
                }
              >
                Approve verified labels
              </button>
            )}
          {user.permissions.includes("analyze") && (
            <button
              className="button secondary"
              onClick={() =>
                action.mutate({
                  url: "/datasets/" + row.id + "/export",
                  download: true,
                })
              }
            >
              <Download size={15} /> Export
            </button>
          )}
        </>
      );
    if (resource === "models" && user.permissions.includes("analyze"))
      return (
        <button
          className="button secondary"
          onClick={() =>
            action.mutate({
              url:
                "/models/" +
                row.id +
                "/" +
                (row.state === "validated" ? "retire" : "register"),
            })
          }
        >
          {row.state === "validated" ? "Retire" : "Register"}
        </button>
      );
    if (resource === "jobs" && user.permissions.includes("analyze")) {
      const method = ["queued", "running"].includes(String(row.status))
        ? "cancel"
        : ["failed", "blocked", "cancelled"].includes(String(row.status))
          ? "retry"
          : "";
      if (method)
        return (
          <button
            className="button secondary"
            onClick={() =>
              action.mutate({ url: "/jobs/" + row.id + "/" + method })
            }
          >
            {readable(method)}
          </button>
        );
    }
    if (canEdit)
      return (
        <button className="button secondary" onClick={() => setEditor(row)}>
          Edit
        </button>
      );
    return null;
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <PageTitle>{page.label}</PageTitle>
          {page.description && <p>{page.description}</p>}
        </div>
        {resource === "reports" && canEdit && (
          <button
            className="button secondary"
            disabled={!filters.farm_id || action.isPending}
            onClick={() =>
              action.mutate({
                url: "/reports/generate" + queryString(parameters),
              })
            }
          >
            Generate for selected farm
          </button>
        )}
        {resource === "recommendations" && canEdit && (
          <button
            className="button secondary"
            disabled={!filters.batch_id || action.isPending}
            onClick={() =>
              action.mutate({
                url: "/recommendations/evaluate",
                body: { batch_id: Number(filters.batch_id) },
              })
            }
          >
            Evaluate selected batch
          </button>
        )}
        {canEdit && resource !== "reports" && (
          <button className="button" onClick={() => setEditor("new")}>
            <Plus size={17} /> Add record
          </button>
        )}
      </div>
      <section className="glass panel">
        {editor && (
          <RecordForm
            key={editor === "new" ? "new" : editor.id}
            resource={resource}
            existing={editor === "new" ? undefined : editor}
            close={() => setEditor(null)}
          />
        )}
        {action.isError && <ErrorMessage error={action.error} />}
        {action.isSuccess && (
          <div className="toast" role="status">
            Action completed.
          </div>
        )}
        {query.isPending ? (
          <Loading />
        ) : query.isError ? (
          <ErrorMessage error={query.error} />
        ) : rows.length === 0 ? (
          <Empty title="No records found">
            Records appear here when they match your access and filters.
          </Empty>
        ) : (
          <>
            {resource === "locations" &&
              rows.some(
                (row) => row.latitude != null && row.longitude != null,
              ) && (
                <Suspense fallback={<Loading />}>
                  <FarmMap rows={rows} />
                </Suspense>
              )}
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th key={column}>{readable(column)}</th>
                    ))}
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      {columns.map((column) => (
                        <td key={column} title={display(row[column])}>
                          {display(row[column])}
                        </td>
                      ))}
                      <td className="row-actions">{actions(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {resource === "experiments" &&
              rows.map((row) => (
                <ExperimentDetails
                  key={row.id}
                  row={row}
                  uncertainty={page.route === "/uncertainty"}
                />
              ))}
          </>
        )}
        <div className="pagination">
          <button
            className="button secondary"
            disabled={!offset}
            onClick={() => setOffset(offset - PAGE_SIZE)}
          >
            Previous
          </button>
          <span>Page {offset / PAGE_SIZE + 1}</span>
          <button
            className="button secondary"
            disabled={rows.length < PAGE_SIZE}
            onClick={() => setOffset(offset + PAGE_SIZE)}
          >
            Next
          </button>
        </div>
      </section>
    </>
  );
}
