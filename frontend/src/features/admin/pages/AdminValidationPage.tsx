import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Plus, Search } from "lucide-react";
import { api, post } from "../../../services/api";
import { useNavCrumbs } from "../../../stores/workspace";
import {
  Empty,
  ErrorMessage,
  Loading,
} from "../../../components/glass/Feedback";
import { LiquidModal } from "../../../components/glass/LiquidModal";
import { StatusBadge } from "../../../components/glass/StatusBadge";
import {
  AdminDrawer,
  AdminKpiCard,
  AdminPageHeader,
  formatShortDate,
} from "../AdminPrimitives";

type ValidationIssue = {
  id: string;
  source: string;
  rule: string;
  severity: "Critical" | "Warning" | "Info";
  owner: string;
  status: "Open" | "Review" | "Resolved" | "Dismissed";
  detected_at: string | null;
  origin: string;
};

export function AdminValidationPage() {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  useNavCrumbs([severity, status]);
  const [selected, setSelected] = useState<ValidationIssue | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [source, setSource] = useState("");
  const [rule, setRule] = useState("");
  const [newSeverity, setNewSeverity] = useState<
    "Critical" | "Warning" | "Info"
  >("Warning");
  const [owner, setOwner] = useState("Administrator");
  const [toast, setToast] = useState("");

  const query = useQuery({
    queryKey: ["admin-validation-issues"],
    queryFn: () => api<ValidationIssue[]>("/admin/validation-issues"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      post<ValidationIssue>("/admin/validation-issues", {
        source: source.trim(),
        rule: rule.trim(),
        severity: newSeverity,
        owner: owner.trim() || "Administrator",
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin-validation-issues"] });
      void client.invalidateQueries({ queryKey: ["admin-overview"] });
      setSource("");
      setRule("");
      setCreateOpen(false);
      setToast("Validation issue logged.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      nextStatus,
    }: {
      id: string;
      nextStatus: ValidationIssue["status"];
    }) =>
      api(`/admin/validation-issues/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      }),
    onSuccess: (_d, vars) => {
      void client.invalidateQueries({ queryKey: ["admin-validation-issues"] });
      void client.invalidateQueries({ queryKey: ["admin-overview"] });
      setSelected(null);
      setToast(`Issue marked as ${vars.nextStatus}.`);
    },
  });

  const issues = query.data ?? [];
  const openCount = issues.filter(
    (i) => i.status === "Open" || i.status === "Review",
  ).length;
  const criticalCount = issues.filter(
    (i) => i.severity === "Critical" && i.status !== "Resolved",
  ).length;
  const resolvedCount = issues.filter((i) => i.status === "Resolved").length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((item) => {
      if (
        q &&
        !`${item.source} ${item.rule} ${item.owner}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (severity && item.severity !== severity) return false;
      if (status && item.status !== status) return false;
      return true;
    });
  }, [issues, search, severity, status]);

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="DATA QUALITY"
        title="Data Validation"
        description="Track missing dates, duplicate identifiers, and rule violations across imported and manual datasets."
        actions={
          <button
            type="button"
            className="button"
            onClick={() => setCreateOpen(true)}
          >
            <Plus size={15} /> Log issue
          </button>
        }
      />

      <div className="adm-kpi-grid">
        <AdminKpiCard
          label="Total Issues"
          value={issues.length}
          hint="All tracked quality flags"
        />
        <AdminKpiCard
          label="Open / Review"
          value={openCount}
          hint="Awaiting resolution"
          tone={openCount > 0 ? "amber" : "green"}
          icon={<AlertTriangle size={16} />}
        />
        <AdminKpiCard
          label="Critical"
          value={criticalCount}
          hint="Unresolved high severity"
          tone={criticalCount > 0 ? "red" : "green"}
        />
        <AdminKpiCard
          label="Resolved"
          value={resolvedCount}
          hint="Verified closed"
          icon={<CheckCircle2 size={16} />}
        />
      </div>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      <section className="glass panel">
        <div className="fm-toolbar adm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search source, rule, or owner…"
              aria-label="Search validation issues"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="adm-filter-row">
            <select
              aria-label="Filter by severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
            >
              <option value="">All severities</option>
              <option value="Critical">Critical</option>
              <option value="Warning">Warning</option>
              <option value="Info">Info</option>
            </select>
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="Open">Open</option>
              <option value="Review">Review</option>
              <option value="Resolved">Resolved</option>
              <option value="Dismissed">Dismissed</option>
            </select>
          </div>
        </div>

        {query.isPending ? (
          <Loading />
        ) : query.isError ? (
          <ErrorMessage error={query.error} />
        ) : filtered.length === 0 ? (
          <Empty title="No validation issues">
            Data quality checks from imports and manual logs will appear here.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Finding / rule</th>
                  <th>Severity</th>
                  <th>Owner</th>
                  <th>Status</th>
                  <th>Detected</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.source}</strong>
                    </td>
                    <td title={item.rule}>{item.rule}</td>
                    <td>
                      <StatusBadge status={item.severity} />
                    </td>
                    <td>{item.owner}</td>
                    <td>
                      <StatusBadge status={item.status} />
                    </td>
                    <td>{formatShortDate(item.detected_at)}</td>
                    <td className="row-actions">
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => setSelected(item)}
                      >
                        Review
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
        title="Validation issue"
        subtitle={selected?.source}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="adm-drawer-stack">
            <div className="adm-kv">
              <span>Severity</span>
              <StatusBadge status={selected.severity} />
            </div>
            <div className="adm-kv">
              <span>Status</span>
              <StatusBadge status={selected.status} />
            </div>
            <div className="adm-kv">
              <span>Owner</span>
              <strong>{selected.owner}</strong>
            </div>
            <div className="adm-kv">
              <span>Detected</span>
              <strong>{formatShortDate(selected.detected_at)}</strong>
            </div>
            <div className="adm-divider" />
            <p>{selected.rule}</p>
            {updateMutation.isError && (
              <ErrorMessage error={updateMutation.error} />
            )}
            <div className="actions">
              {(["Review", "Resolved", "Dismissed", "Open"] as const).map(
                (nextStatus) => (
                  <button
                    key={nextStatus}
                    type="button"
                    className={
                      nextStatus === "Resolved" ? "button" : "button secondary"
                    }
                    disabled={
                      updateMutation.isPending || selected.status === nextStatus
                    }
                    onClick={() =>
                      updateMutation.mutate({ id: selected.id, nextStatus })
                    }
                  >
                    {nextStatus === "Review"
                      ? "Mark in review"
                      : nextStatus === "Resolved"
                        ? "Resolve"
                        : nextStatus === "Dismissed"
                          ? "Dismiss"
                          : "Reopen"}
                  </button>
                ),
              )}
            </div>
          </div>
        )}
      </AdminDrawer>

      <LiquidModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        dirty={Boolean(source || rule)}
        size="md"
        title="Log validation issue"
        subtitle="Record a data quality finding for follow-up review."
      >
        <form
          className="fm-form"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
        >
          <div className="form-grid admin-user-grid">
            <label>
              <span>
                Source / workbook <em className="req">*</em>
              </span>
              <input
                type="text"
                required
                placeholder="e.g., QA_QC-Management.xlsx"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              />
            </label>
            <label>
              <span>
                Finding / rule <em className="req">*</em>
              </span>
              <textarea
                required
                placeholder="Describe the missing value, conflict, or duplicate…"
                value={rule}
                onChange={(e) => setRule(e.target.value)}
              />
            </label>
            <label>
              <span>Severity</span>
              <select
                value={newSeverity}
                onChange={(e) =>
                  setNewSeverity(
                    e.target.value as "Critical" | "Warning" | "Info",
                  )
                }
              >
                <option value="Critical">Critical</option>
                <option value="Warning">Warning</option>
                <option value="Info">Info</option>
              </select>
            </label>
            <label>
              <span>Owner</span>
              <input
                type="text"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
              />
            </label>
          </div>
          {createMutation.isError && (
            <ErrorMessage error={createMutation.error} />
          )}
          <div className="actions">
            <button
              type="button"
              className="button secondary"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="button"
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? "Saving…" : "Log issue"}
            </button>
          </div>
        </form>
      </LiquidModal>
    </div>
  );
}
