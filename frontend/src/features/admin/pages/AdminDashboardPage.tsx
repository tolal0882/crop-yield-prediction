import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Database,
  Download,
  MapPin,
  ShieldCheck,
  Users,
} from "lucide-react";
import { api } from "../../../services/api";
import { useNavCrumbs } from "../../../stores/workspace";
import {
  Empty,
  ErrorMessage,
  Loading,
} from "../../../components/glass/Feedback";
import { StatusBadge } from "../../../components/glass/StatusBadge";
import {
  AdminKpiCard,
  AdminPageHeader,
  adminRoleLabel,
  AdminSegmented,
  downloadBlob,
  formatShortDate,
} from "../AdminPrimitives";

type OverviewResponse = {
  counts: {
    total_users: number;
    active_users: number;
    suspended_users: number;
    total_farms: number;
    active_farms: number;
    total_zones: number;
    total_blocks: number;
    active_batches: number;
    open_issues: number;
    total_imports: number;
    total_audit_events: number;
    active_sessions: number;
  };
  activity: { date: string; events: number }[];
  health: { service: string; status: string; detail: string }[];
  recent_events: {
    id: number;
    action: string;
    entity: string;
    record_id: number;
    actor_name: string;
    actor_email: string;
    actor_role: string;
    created_at: string | null;
  }[];
};

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const [range, setRange] = useState<"7" | "30">("7");
  useNavCrumbs([range === "7" ? "7 days" : "30 days"]);
  const [exportErr, setExportErr] = useState("");
  const [exporting, setExporting] = useState(false);

  const query = useQuery({
    queryKey: ["admin-overview", range],
    queryFn: () => api<OverviewResponse>(`/admin/overview?days=${range}`),
  });

  async function handleExport() {
    setExportErr("");
    setExporting(true);
    try {
      await downloadBlob("/admin/backups/export", "yieldlab-snapshot.json");
    } catch (err) {
      setExportErr(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  }

  const data = query.data;
  const points = (data?.activity ?? []).map((p) => p.events);
  const totalWindowEvents = points.reduce((sum, n) => sum + n, 0);

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="SYSTEM CONTROL"
        title="Admin Dashboard"
        description="Monitor accounts, farm infrastructure, validation alerts, and audit activity across YieldLab Cambodia."
        actions={
          <>
            <AdminSegmented
              idPrefix="adm-dash-range"
              label="Activity time range"
              value={range}
              onChange={setRange}
              options={[
                { value: "7", label: "7 days" },
                { value: "30", label: "30 days" },
              ]}
            />
            <button
              type="button"
              className="button"
              disabled={exporting}
              onClick={() => void handleExport()}
            >
              <Download size={15} />
              {exporting ? "Preparing…" : "Export snapshot"}
            </button>
          </>
        }
      />

      {exportErr && <ErrorMessage error={new Error(exportErr)} />}

      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorMessage error={query.error} />
      ) : !data ? (
        <Empty title="No telemetry available" />
      ) : (
        <>
          <div className="adm-kpi-grid">
            <AdminKpiCard
              label="Total Users"
              value={data.counts.total_users}
              hint={`${data.counts.active_users} active · ${data.counts.suspended_users} suspended`}
              icon={<Users size={16} />}
              points={points}
            />
            <AdminKpiCard
              label="Active Farms"
              value={data.counts.active_farms}
              hint={`${data.counts.total_zones} zones · ${data.counts.total_blocks} blocks`}
              icon={<MapPin size={16} />}
              tone="blue"
            />
            <AdminKpiCard
              label="Validation Issues"
              value={data.counts.open_issues}
              hint={`${data.counts.total_imports} import runs recorded`}
              icon={<AlertTriangle size={16} />}
              tone={data.counts.open_issues > 0 ? "amber" : "green"}
            />
            <AdminKpiCard
              label="Audit Events"
              value={data.counts.total_audit_events}
              hint={`${totalWindowEvents} in last ${range} days`}
              icon={<Activity size={16} />}
              points={points}
            />
          </div>

          <div className="adm-grid-2">
            <section className="glass panel">
              <div className="panel-heading">
                <div>
                  <h2>System health</h2>
                  <p>Live status checks against your database and sessions.</p>
                </div>
                <Database size={18} aria-hidden="true" />
              </div>
              <div className="adm-health-list">
                {data.health.map((item) => (
                  <div className="adm-health-row" key={item.service}>
                    <div>
                      <strong>{item.service}</strong>
                      <small>{item.detail}</small>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                ))}
              </div>
            </section>

            <section className="glass panel">
              <div className="panel-heading">
                <div>
                  <h2>Quick actions</h2>
                  <p>Jump directly to key administrator workflows.</p>
                </div>
                <ShieldCheck size={18} aria-hidden="true" />
              </div>
              <div className="adm-quick-grid">
                {[
                  {
                    label: "Manage users",
                    desc: "Add, edit, suspend, or assign farm access",
                    to: "/admin/users",
                  },
                  {
                    label: "Configure roles",
                    desc: "Toggle permissions across all 7 positions",
                    to: "/admin/roles",
                  },
                  {
                    label: "Farm configuration",
                    desc: "Locations, farms, zones, blocks, and batches",
                    to: "/farm-management",
                  },
                  {
                    label: "Import & export",
                    desc: "CSV/Excel upload, templates, and backups",
                    to: "/admin/import-export",
                  },
                  {
                    label: "QA/QC standards",
                    desc: "Sampling rules, thresholds, and rejection reasons",
                    to: "/admin/qaqc",
                  },
                  {
                    label: "System settings",
                    desc: "General, security, alerts, and integrations",
                    to: "/admin/settings",
                  },
                ].map((item) => (
                  <button
                    key={item.to}
                    type="button"
                    className="adm-quick-card"
                    onClick={() => navigate(item.to)}
                  >
                    <div>
                      <strong>{item.label}</strong>
                      <small>{item.desc}</small>
                    </div>
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          </div>

          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Recent activity</h2>
                <p>Latest audited actions recorded in the database.</p>
              </div>
              <button
                type="button"
                className="button secondary"
                onClick={() => navigate("/admin/audit")}
              >
                View all logs
              </button>
            </div>
            {data.recent_events.length === 0 ? (
              <Empty title="No audit activity yet">
                Create or update records to populate the system activity log.
              </Empty>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Actor</th>
                      <th>Position</th>
                      <th>Action</th>
                      <th>Resource</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent_events.map((ev) => (
                      <tr key={ev.id}>
                        <td>{formatShortDate(ev.created_at)}</td>
                        <td>
                          <strong>{ev.actor_name}</strong>
                        </td>
                        <td>
                          <span className="admin-role-pill">
                            {adminRoleLabel(ev.actor_role)}
                          </span>
                        </td>
                        <td>
                          <StatusBadge status={ev.action} />
                        </td>
                        <td>{ev.entity.replaceAll("_", " ")}</td>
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
