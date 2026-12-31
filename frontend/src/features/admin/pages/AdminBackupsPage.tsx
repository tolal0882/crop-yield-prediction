import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Download, HardDrive, ShieldCheck } from "lucide-react";
import { api, post } from "../../../services/api";
import {
  Empty,
  ErrorMessage,
  Loading,
} from "../../../components/glass/Feedback";
import { StatusBadge } from "../../../components/glass/StatusBadge";
import {
  AdminKpiCard,
  AdminPageHeader,
  AdminToggle,
  downloadBlob,
  formatBytes,
  formatShortDate,
} from "../AdminPrimitives";

type BackupEntry = {
  id: string;
  type: string;
  size_bytes: number;
  sha256: string;
  total_rows: number;
  row_counts: Record<string, number>;
  created_at: string;
  created_by: string;
  status: string;
};

type BackupResponse = {
  schedule: {
    daily_snapshot: boolean;
    weekly_archive: boolean;
    retention_days: number;
  };
  history: BackupEntry[];
};

export function AdminBackupsPage() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-backups"],
    queryFn: () => api<BackupResponse>("/admin/backups"),
  });

  const [schedule, setSchedule] = useState<BackupResponse["schedule"] | null>(
    null,
  );
  const [toast, setToast] = useState("");
  const [exportErr, setExportErr] = useState("");

  useEffect(() => {
    if (query.data) setSchedule(structuredClone(query.data.schedule));
  }, [query.data]);

  const createSnapshot = useMutation({
    mutationFn: () => post<BackupEntry>("/admin/backups/snapshot"),
    onSuccess: (entry) => {
      void client.invalidateQueries({ queryKey: ["admin-backups"] });
      setToast(
        `Snapshot ${entry.id} verified (${entry.total_rows} rows, SHA-256 ${entry.sha256.slice(0, 12)}…).`,
      );
    },
  });

  const saveSchedule = useMutation({
    mutationFn: () =>
      api("/admin/backups/schedule", {
        method: "PUT",
        body: JSON.stringify(schedule),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin-backups"] });
      setToast("Backup policy updated.");
    },
  });

  async function handleDownload() {
    setExportErr("");
    try {
      await downloadBlob("/admin/backups/export", "yieldlab-snapshot.json");
    } catch (err) {
      setExportErr(err instanceof Error ? err.message : "Download failed.");
    }
  }

  const history = query.data?.history ?? [];
  const latest = history[0];
  const scheduleDirty =
    schedule !== null &&
    query.data !== undefined &&
    JSON.stringify(schedule) !== JSON.stringify(query.data.schedule);

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="RESILIENCE"
        title="Backup & Recovery"
        description="Generate SHA-256 verified logical JSON snapshots without exposing passwords or session tokens."
        actions={
          <>
            <button
              type="button"
              className="button secondary"
              onClick={() => void handleDownload()}
            >
              <Download size={15} /> Download JSON
            </button>
            <button
              type="button"
              className="button"
              disabled={createSnapshot.isPending}
              onClick={() => createSnapshot.mutate()}
            >
              <Database size={15} />
              {createSnapshot.isPending ? "Creating…" : "Create snapshot"}
            </button>
          </>
        }
      />

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {exportErr && <ErrorMessage error={new Error(exportErr)} />}
      {createSnapshot.isError && <ErrorMessage error={createSnapshot.error} />}
      {saveSchedule.isError && <ErrorMessage error={saveSchedule.error} />}

      {query.isPending || !schedule ? (
        <Loading />
      ) : query.isError ? (
        <ErrorMessage error={query.error} />
      ) : (
        <>
          <div className="adm-kpi-grid">
            <AdminKpiCard
              label="Recorded Snapshots"
              value={history.length}
              hint="Verified logical entries"
              icon={<HardDrive size={16} />}
            />
            <AdminKpiCard
              label="Latest Size"
              value={latest ? formatBytes(latest.size_bytes) : "—"}
              hint={latest ? `${latest.total_rows} rows` : "No snapshot yet"}
            />
            <AdminKpiCard
              label="Retention Policy"
              value={`${schedule.retention_days} days`}
              hint="Target archive window"
              tone="blue"
            />
            <AdminKpiCard
              label="Credential Safety"
              value="Protected"
              hint="Password hashes excluded"
              icon={<ShieldCheck size={16} />}
            />
          </div>

          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Backup schedule policy</h2>
                <p>Save preferred snapshot frequency and retention targets.</p>
              </div>
              <button
                type="button"
                className="button secondary"
                disabled={!scheduleDirty || saveSchedule.isPending}
                onClick={() => saveSchedule.mutate()}
              >
                {saveSchedule.isPending ? "Saving…" : "Save policy"}
              </button>
            </div>
            <div className="adm-perm-list">
              <div className="adm-perm-row">
                <div>
                  <strong>Daily logical snapshot</strong>
                  <small>Recommended operational backup cadence.</small>
                </div>
                <AdminToggle
                  checked={schedule.daily_snapshot}
                  label="Daily logical snapshot"
                  onChange={(daily_snapshot) =>
                    setSchedule({ ...schedule, daily_snapshot })
                  }
                />
              </div>
              <div className="adm-perm-row">
                <div>
                  <strong>Weekly archive</strong>
                  <small>Keep a weekly verified checksum archive.</small>
                </div>
                <AdminToggle
                  checked={schedule.weekly_archive}
                  label="Weekly archive"
                  onChange={(weekly_archive) =>
                    setSchedule({ ...schedule, weekly_archive })
                  }
                />
              </div>
              <div className="adm-perm-row">
                <div>
                  <strong>Retention window (days)</strong>
                  <small>Days to preserve backup snapshots.</small>
                </div>
                <input
                  type="number"
                  min={7}
                  max={3650}
                  style={{ width: 110 }}
                  value={schedule.retention_days}
                  onChange={(e) =>
                    setSchedule({
                      ...schedule,
                      retention_days: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>
          </section>

          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Snapshot history</h2>
                <p>Recorded checksum manifests for every generated snapshot.</p>
              </div>
            </div>
            {history.length === 0 ? (
              <Empty title="No snapshots recorded yet">
                Click Create snapshot above to generate a verified database
                manifest.
              </Empty>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Snapshot</th>
                      <th>Created</th>
                      <th>Created by</th>
                      <th>Rows</th>
                      <th>Size</th>
                      <th>SHA-256</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.id}</strong>
                        </td>
                        <td>{formatShortDate(item.created_at)}</td>
                        <td>{item.created_by}</td>
                        <td>{item.total_rows}</td>
                        <td>{formatBytes(item.size_bytes)}</td>
                        <td title={item.sha256}>
                          <code>{item.sha256.slice(0, 14)}…</code>
                        </td>
                        <td>
                          <StatusBadge status={item.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
