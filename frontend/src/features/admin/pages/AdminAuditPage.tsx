import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Search } from "lucide-react";
import { api } from "../../../services/api";
import { useNavCrumbs } from "../../../stores/workspace";
import {
  Empty,
  ErrorMessage,
  Loading,
} from "../../../components/glass/Feedback";
import { StatusBadge } from "../../../components/glass/StatusBadge";
import {
  AdminDrawer,
  AdminKpiCard,
  AdminPageHeader,
  adminRoleLabel,
  downloadBlob,
  formatShortDate,
} from "../AdminPrimitives";

type AuditLogItem = {
  id: number;
  action: string;
  entity: string;
  record_id: number;
  farm_id: number | null;
  farm_name: string | null;
  actor_name: string;
  actor_email: string;
  actor_role: string;
  created_at: string | null;
};

export function AdminAuditPage() {
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  useNavCrumbs([
    action ? action[0].toUpperCase() + action.slice(1) : "",
    entity ? entity.replaceAll("_", " ") : "",
  ]);
  const [selected, setSelected] = useState<AuditLogItem | null>(null);
  const [exportErr, setExportErr] = useState("");

  const query = useQuery({
    queryKey: ["admin-audit-logs", search, action, entity],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("q", search.trim());
      if (action) qs.set("action", action);
      if (entity) qs.set("entity", entity);
      qs.set("limit", "200");
      return api<AuditLogItem[]>(`/admin/audit-logs?${qs.toString()}`);
    },
  });

  const rows = query.data ?? [];
  const uniqueActions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.action))).sort(),
    [rows],
  );
  const uniqueEntities = useMemo(
    () => Array.from(new Set(rows.map((r) => r.entity))).sort(),
    [rows],
  );

  async function handleExport(format: "csv" | "json") {
    setExportErr("");
    try {
      const qs = new URLSearchParams({ format });
      if (search.trim()) qs.set("q", search.trim());
      if (action) qs.set("action", action);
      if (entity) qs.set("entity", entity);
      await downloadBlob(
        `/admin/audit-logs/export?${qs.toString()}`,
        `yieldlab-audit-logs.${format}`,
      );
    } catch (err) {
      setExportErr(err instanceof Error ? err.message : "Export failed.");
    }
  }

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="GOVERNANCE"
        title="Audit Logs"
        description="Trace user actions, configuration updates, role changes, and data imports across the platform."
        actions={
          <>
            <button
              type="button"
              className="button secondary"
              onClick={() => void handleExport("csv")}
            >
              <Download size={14} /> Export CSV
            </button>
            <button
              type="button"
              className="button"
              onClick={() => void handleExport("json")}
            >
              <Download size={14} /> Export JSON
            </button>
          </>
        }
      />

      <div className="adm-kpi-grid">
        <AdminKpiCard
          label="Matching Events"
          value={rows.length}
          hint="Current filter window"
        />
        <AdminKpiCard
          label="Action Types"
          value={uniqueActions.length}
          hint="Distinct event verbs"
          tone="blue"
        />
        <AdminKpiCard
          label="Resources Touched"
          value={uniqueEntities.length}
          hint="Distinct system entities"
        />
        <AdminKpiCard
          label="Retention"
          value="Immutable"
          hint="Append-only audit trail"
        />
      </div>

      {exportErr && <ErrorMessage error={new Error(exportErr)} />}

      <section className="glass panel">
        <div className="fm-toolbar adm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search actor, action, resource, or farm…"
              aria-label="Search audit logs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="adm-filter-row">
            <select
              aria-label="Filter by action"
              value={action}
              onChange={(e) => setAction(e.target.value)}
            >
              <option value="">All actions</option>
              {[
                "create",
                "update",
                "delete",
                "archive",
                "restore",
                "suspend",
                "activate",
              ].map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by entity"
              value={entity}
              onChange={(e) => setEntity(e.target.value)}
            >
              <option value="">All resources</option>
              {uniqueEntities.map((ent) => (
                <option key={ent} value={ent}>
                  {ent.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </div>
        </div>

        {query.isPending ? (
          <Loading />
        ) : query.isError ? (
          <ErrorMessage error={query.error} />
        ) : rows.length === 0 ? (
          <Empty title="No audit events match">
            Adjust your filters or perform system actions to log events.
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
                  <th>Farm</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((ev) => (
                  <tr key={ev.id}>
                    <td>{formatShortDate(ev.created_at)}</td>
                    <td>
                      <div className="admin-cell-stack">
                        <strong>{ev.actor_name}</strong>
                        <small>{ev.actor_email}</small>
                      </div>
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
                    <td>{ev.farm_name ?? "Platform"}</td>
                    <td className="row-actions">
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => setSelected(ev)}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <AdminDrawer
        open={Boolean(selected)}
        title="Audit event detail"
        subtitle={selected ? (formatShortDate(selected.created_at) ?? "") : ""}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="adm-drawer-stack">
            <div className="adm-kv">
              <span>Actor</span>
              <strong>{selected.actor_name}</strong>
            </div>
            <div className="adm-kv">
              <span>Email</span>
              <strong>{selected.actor_email}</strong>
            </div>
            <div className="adm-kv">
              <span>Position</span>
              <strong>{adminRoleLabel(selected.actor_role)}</strong>
            </div>
            <div className="adm-kv">
              <span>Action</span>
              <StatusBadge status={selected.action} />
            </div>
            <div className="adm-kv">
              <span>Resource</span>
              <strong>{selected.entity.replaceAll("_", " ")}</strong>
            </div>
            <div className="adm-kv">
              <span>Record ref</span>
              <strong>#{selected.record_id}</strong>
            </div>
            <div className="adm-kv">
              <span>Farm scope</span>
              <strong>{selected.farm_name ?? "Platform-wide"}</strong>
            </div>
          </div>
        )}
      </AdminDrawer>
    </div>
  );
}
