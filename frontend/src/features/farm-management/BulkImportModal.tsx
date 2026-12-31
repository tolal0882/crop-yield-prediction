import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, History, Upload } from "lucide-react";
import { api, post, type User } from "../../services/api";
import { useWorkspace } from "../../stores/workspace";
import { Empty, ErrorMessage, Loading } from "../../components/glass/Feedback";
import { LiquidModal } from "../../components/glass/LiquidModal";
import { SearchableSelect } from "../../components/glass/SearchableSelect";
import { StatusBadge } from "../../components/glass/StatusBadge";
import { invalidateFarmData, type FarmRecord } from "./types";

const ENTITIES = [
  { id: "locations", label: "1. Locations" },
  { id: "farms", label: "2. Farms" },
  { id: "zones", label: "3. Zones" },
  { id: "blocks", label: "4. Blocks" },
  { id: "cycles", label: "5. Cycles" },
  { id: "batches", label: "6. Batches" },
] as const;

type PreviewResponse = {
  entity: string;
  filename: string;
  headers: string[];
  target_columns: string[];
  required_columns: string[];
  suggested_mapping: Record<string, string>;
  summary: { total: number; valid: number; duplicates: number; errors: number };
  row_errors: { row: number; errors: string[] }[];
  preview_rows: {
    row: number;
    status: string;
    errors: string[];
    mapped: Record<string, unknown>;
  }[];
};

type ImportRun = {
  id: number;
  created_at: string;
  entity_type: string;
  filename: string;
  status: string;
  total_rows: number;
  inserted_rows: number;
  skipped_rows: number;
  error_count: number;
};

export function BulkImportModal({
  user,
  onClose,
}: {
  user: User;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const filters = useWorkspace((state) => state.filters);
  const [tab, setTab] = useState<"import" | "history">("import");
  const [entity, setEntity] = useState<string>("blocks");
  const [farmId, setFarmId] = useState<string>(filters.farm_id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [commitMessage, setCommitMessage] = useState("");

  const farms = useQuery({
    queryKey: ["fm-farms", { limit: "500" }],
    queryFn: () => api<FarmRecord[]>("/farms?limit=500"),
  });
  const history = useQuery({
    queryKey: ["fm-import-history"],
    queryFn: () => api<ImportRun[]>("/farm-imports/history"),
    enabled: tab === "history",
  });

  const runPreview = useMutation({
    mutationFn: async (override?: {
      file?: File;
      mapping?: Record<string, string>;
      entity?: string;
      farmId?: string;
    }) => {
      const activeFile = override?.file ?? file;
      const activeEntity = override?.entity ?? entity;
      const activeFarm = override?.farmId ?? farmId;
      if (!activeFile) throw new Error("Choose a CSV or Excel file first.");
      const form = new FormData();
      form.append("entity", activeEntity);
      form.append("file", activeFile);
      if (activeFarm) form.append("farm_id", activeFarm);
      if (override?.mapping)
        form.append("mapping", JSON.stringify(override.mapping));
      return post<PreviewResponse>("/farm-imports/preview", form);
    },
    onSuccess: (data) => {
      setPreview(data);
      setMapping(data.suggested_mapping);
      setCommitMessage("");
    },
  });

  const commit = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose a CSV or Excel file first.");
      const form = new FormData();
      form.append("entity", entity);
      form.append("file", file);
      if (farmId) form.append("farm_id", farmId);
      form.append("mapping", JSON.stringify(mapping));
      form.append("skip_duplicates", String(skipDuplicates));
      return post<{ inserted: number; skipped: number; run_id: number }>(
        "/farm-imports/commit",
        form,
      );
    },
    onSuccess: (res) => {
      invalidateFarmData(client);
      setCommitMessage(
        `Import #${res.run_id} completed: ${res.inserted} record(s) inserted, ${res.skipped} duplicate(s) skipped.`,
      );
      setPreview(null);
      setFile(null);
    },
  });

  const isAdmin = user.permissions.includes("admin");
  const canFarm = user.permissions.includes("farm");

  return (
    <LiquidModal
      open
      size="xl"
      title="Bulk import farm records"
      subtitle="Import in dependency order: Locations → Farms → Zones → Blocks → Production Cycles → Planting Batches."
      onClose={onClose}
    >
      <div className="fm-segmented fm-modal-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "import"}
          className={tab === "import" ? "is-active" : ""}
          onClick={() => setTab("import")}
        >
          <Upload size={14} /> Import wizard
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "history"}
          className={tab === "history" ? "is-active" : ""}
          onClick={() => setTab("history")}
        >
          <History size={14} /> Import history
        </button>
      </div>

      {tab === "history" ? (
        history.isPending ? (
          <Loading />
        ) : history.isError ? (
          <ErrorMessage error={history.error} />
        ) : history.data.length === 0 ? (
          <Empty title="No imports yet" />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Entity</th>
                  <th>File</th>
                  <th>Total</th>
                  <th>Inserted</th>
                  <th>Skipped</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {history.data.map((run) => (
                  <tr key={run.id}>
                    <td>#{run.id}</td>
                    <td>{run.entity_type}</td>
                    <td>{run.filename}</td>
                    <td>{run.total_rows}</td>
                    <td>{run.inserted_rows}</td>
                    <td>{run.skipped_rows}</td>
                    <td>
                      <StatusBadge status={run.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="fm-form">
          <div className="fm-entity-tabs">
            {ENTITIES.map((item) => {
              const locked =
                (item.id === "farms" && !isAdmin) || (!isAdmin && !canFarm);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={locked}
                  className={`button secondary btn-sm ${entity === item.id ? "is-active" : ""}`}
                  onClick={() => {
                    setEntity(item.id);
                    setPreview(null);
                    setCommitMessage("");
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="fm-template-bar">
            <span>
              Download blank template for <strong>{entity}</strong>:
            </span>
            <div className="fm-template-links">
              <a
                className="button secondary btn-sm"
                href={`/api/v1/farm-imports/templates/${entity}?format=csv`}
                download
              >
                <Download size={14} /> CSV template
              </a>
              <a
                className="button secondary btn-sm"
                href={`/api/v1/farm-imports/templates/${entity}?format=xlsx`}
                download
              >
                <Download size={14} /> Excel (.xlsx)
              </a>
            </div>
          </div>

          <div className="form-grid fm-grid-2">
            {entity !== "locations" && entity !== "farms" && (
              <div className="field-group">
                <label htmlFor="imp-farm">
                  Target farm (optional if column mapped)
                </label>
                <SearchableSelect
                  id="imp-farm"
                  label="Target farm"
                  allLabel="Use farm column from file"
                  options={(farms.data ?? []).map((f) => ({
                    value: String(f.id),
                    label: f.name,
                    sublabel: f.code || "",
                  }))}
                  value={farmId}
                  onChange={setFarmId}
                />
              </div>
            )}
            <label>
              Upload CSV or Excel file (.csv / .xlsx)
              <input
                type="file"
                accept=".csv,.xlsx"
                onChange={(event) => {
                  const chosen = event.target.files?.[0] ?? null;
                  setFile(chosen);
                  setPreview(null);
                  setCommitMessage("");
                  if (chosen) runPreview.mutate({ file: chosen });
                }}
              />
            </label>
          </div>

          {commitMessage && (
            <div className="toast" role="status">
              {commitMessage}
            </div>
          )}
          {runPreview.isError && <ErrorMessage error={runPreview.error} />}
          {commit.isError && <ErrorMessage error={commit.error} />}

          {runPreview.isPending && <Loading />}

          {preview && (
            <>
              <div className="fm-stat-strip">
                <div className="fm-mini-stat">
                  <span>Total rows</span>
                  <strong>{preview.summary.total}</strong>
                </div>
                <div className="fm-mini-stat">
                  <span>Valid</span>
                  <strong>{preview.summary.valid}</strong>
                </div>
                <div className="fm-mini-stat">
                  <span>Duplicates</span>
                  <strong>{preview.summary.duplicates}</strong>
                </div>
                <div className="fm-mini-stat">
                  <span>Errors</span>
                  <strong>{preview.summary.errors}</strong>
                </div>
              </div>

              <section className="fm-subpanel">
                <h3>Column mapping</h3>
                <div className="form-grid">
                  {preview.target_columns.map((col) => {
                    const isReq = preview.required_columns.includes(col);
                    return (
                      <label key={col}>
                        {col} {isReq ? "*" : ""}
                        <select
                          value={mapping[col] ?? ""}
                          onChange={(e) =>
                            setMapping((prev) => ({
                              ...prev,
                              [col]: e.target.value,
                            }))
                          }
                        >
                          <option value="">(Unmapped)</option>
                          {preview.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="button secondary btn-sm"
                  onClick={() => runPreview.mutate({ mapping })}
                >
                  Re-validate with updated mapping
                </button>
              </section>

              <section className="fm-subpanel">
                <h3>Row preview ({preview.preview_rows.length})</h3>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Row</th>
                        <th>Status</th>
                        {preview.target_columns.slice(0, 6).map((c) => (
                          <th key={c}>{c}</th>
                        ))}
                        <th>Issues</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.preview_rows.map((r) => (
                        <tr key={r.row}>
                          <td>{r.row}</td>
                          <td>
                            <StatusBadge status={r.status} />
                          </td>
                          {preview.target_columns.slice(0, 6).map((c) => (
                            <td key={c}>
                              {r.mapped[c] == null || r.mapped[c] === ""
                                ? "—"
                                : String(r.mapped[c])}
                            </td>
                          ))}
                          <td>{r.errors.join("; ") || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="fm-import-footer">
                <label className="fm-checkbox">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                  />
                  Skip duplicate rows safely
                </label>
                <div className="actions">
                  <button
                    type="button"
                    className="button secondary"
                    onClick={onClose}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="button"
                    disabled={
                      preview.summary.errors > 0 ||
                      preview.summary.valid === 0 ||
                      commit.isPending
                    }
                    onClick={() => commit.mutate()}
                  >
                    {commit.isPending
                      ? "Importing…"
                      : `Confirm import (${preview.summary.valid} valid)`}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </LiquidModal>
  );
}
