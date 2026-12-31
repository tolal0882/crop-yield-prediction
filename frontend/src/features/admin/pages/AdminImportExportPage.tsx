import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { api, type User } from "../../../services/api";
import {
  Empty,
  ErrorMessage,
  Loading,
} from "../../../components/glass/Feedback";
import { StatusBadge } from "../../../components/glass/StatusBadge";
import { BulkImportModal } from "../../farm-management/BulkImportModal";
import {
  AdminPageHeader,
  downloadBlob,
  formatShortDate,
} from "../AdminPrimitives";

type ImportRun = {
  id: number;
  entity_type: string;
  filename: string;
  sha256: string;
  status: string;
  total_rows: number;
  inserted_rows: number;
  skipped_rows: number;
  error_count: number;
  created_at: string;
};

const IMPORT_ENTITIES = [
  { id: "locations", label: "Farm locations" },
  { id: "farms", label: "Farms" },
  { id: "zones", label: "Zones" },
  { id: "blocks", label: "Blocks" },
  { id: "cycles", label: "Production cycles" },
  { id: "batches", label: "Planting batches" },
];

const EXPORT_ENTITIES = [
  ...IMPORT_ENTITIES,
  { id: "crops", label: "Crops" },
  { id: "varieties", label: "Varieties" },
  { id: "stages", label: "Growth stages" },
  { id: "users", label: "Users (no passwords)" },
];

export function AdminImportExportPage({ user }: { user: User }) {
  const [importOpen, setImportOpen] = useState(false);
  const [exportErr, setExportErr] = useState("");
  const [toast, setToast] = useState("");

  const historyQuery = useQuery({
    queryKey: ["farm-import-history"],
    queryFn: () => api<ImportRun[]>("/farm-imports/history"),
  });

  async function handleExport(entity: string, format: "csv" | "json") {
    setExportErr("");
    setToast("");
    try {
      await downloadBlob(
        `/admin/export/${entity}?format=${format}`,
        `yieldlab-${entity}.${format}`,
      );
      setToast(`Downloaded yieldlab-${entity}.${format}.`);
    } catch (err) {
      setExportErr(err instanceof Error ? err.message : "Export failed.");
    }
  }

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="DATA PIPELINE"
        title="Data Import & Export"
        description="Import operational CSV or Excel workbooks in dependency order and export verified database tables."
        actions={
          <button
            type="button"
            className="button"
            onClick={() => setImportOpen(true)}
          >
            <Upload size={15} /> Launch bulk import
          </button>
        }
      />

      {exportErr && <ErrorMessage error={new Error(exportErr)} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      <div className="adm-grid-2">
        <section className="glass panel">
          <div className="panel-heading">
            <div>
              <h2>Import templates</h2>
              <p>
                Download validated header-only templates before uploading data.
              </p>
            </div>
            <FileSpreadsheet size={18} aria-hidden="true" />
          </div>
          <div className="adm-export-list">
            {IMPORT_ENTITIES.map((item) => (
              <div className="adm-export-row" key={item.id}>
                <strong>{item.label}</strong>
                <div className="adm-export-actions">
                  <a
                    className="button secondary"
                    href={`/api/v1/farm-imports/templates/${item.id}?format=csv`}
                    download
                  >
                    CSV
                  </a>
                  <a
                    className="button secondary"
                    href={`/api/v1/farm-imports/templates/${item.id}?format=xlsx`}
                    download
                  >
                    Excel
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="glass panel">
          <div className="panel-heading">
            <div>
              <h2>Export database tables</h2>
              <p>Credentials and session tokens are always excluded.</p>
            </div>
            <Download size={18} aria-hidden="true" />
          </div>
          <div className="adm-export-list">
            {EXPORT_ENTITIES.map((item) => (
              <div className="adm-export-row" key={item.id}>
                <strong>{item.label}</strong>
                <div className="adm-export-actions">
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => void handleExport(item.id, "csv")}
                  >
                    CSV
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => void handleExport(item.id, "json")}
                  >
                    JSON
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="glass panel">
        <div className="panel-heading">
          <div>
            <h2>Import history</h2>
            <p>
              Atomic CSV/Excel import runs recorded with SHA-256 provenance.
            </p>
          </div>
        </div>
        {historyQuery.isPending ? (
          <Loading />
        ) : historyQuery.isError ? (
          <ErrorMessage error={historyQuery.error} />
        ) : (historyQuery.data ?? []).length === 0 ? (
          <Empty title="No imports recorded yet">
            Use Launch bulk import above to preview and commit records.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>File</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Inserted</th>
                  <th>Skipped</th>
                  <th>Errors</th>
                </tr>
              </thead>
              <tbody>
                {(historyQuery.data ?? []).map((run) => (
                  <tr key={run.id}>
                    <td>{formatShortDate(run.created_at)}</td>
                    <td title={run.sha256}>{run.filename}</td>
                    <td>{run.entity_type}</td>
                    <td>
                      <StatusBadge status={run.status} />
                    </td>
                    <td>{run.inserted_rows}</td>
                    <td>{run.skipped_rows}</td>
                    <td>{run.error_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {importOpen && (
        <BulkImportModal user={user} onClose={() => setImportOpen(false)} />
      )}
    </div>
  );
}
