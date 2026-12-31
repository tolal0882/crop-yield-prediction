import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { api } from "../../../services/api";
import { useNavCrumbs } from "../../../stores/workspace";
import {
  Empty,
  ErrorMessage,
  Loading,
} from "../../../components/glass/Feedback";
import { StatusBadge } from "../../../components/glass/StatusBadge";
import {
  ADMIN_PERMISSION_META,
  AdminPageHeader,
  adminPermissionLabel,
  adminRoleDescription,
  adminRoleLabel,
  AdminToggle,
} from "../AdminPrimitives";

type RoleMatrixResponse = {
  roles: { id: number; name: string; permissions: string[] }[];
  permissions: { id: number; name: string }[];
};

export function AdminRolesPage() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-role-matrix"],
    queryFn: () => api<RoleMatrixResponse>("/admin/role-matrix"),
  });

  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [draft, setDraft] = useState<string[]>([]);
  const [toast, setToast] = useState("");

  const roles = query.data?.roles ?? [];
  const permissions = query.data?.permissions ?? [];
  const activeRole =
    roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null;
  useNavCrumbs(activeRole ? [adminRoleLabel(activeRole.name)] : []);

  useEffect(() => {
    if (activeRole) {
      setSelectedRoleId(activeRole.id);
      setDraft(activeRole.permissions);
    }
  }, [activeRole?.id, query.dataUpdatedAt]);

  const dirty =
    activeRole !== null &&
    [...draft].sort().join(",") !==
      [...activeRole.permissions].sort().join(",");

  const saveMutation = useMutation({
    mutationFn: () =>
      api(`/admin/role-matrix/${activeRole!.id}`, {
        method: "PUT",
        body: JSON.stringify({ permissions: draft }),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin-role-matrix"] });
      void client.invalidateQueries({ queryKey: ["me"] });
      setToast(`${adminRoleLabel(activeRole?.name)} permissions saved.`);
    },
  });

  function toggle(permName: string) {
    setToast("");
    setDraft((prev) =>
      prev.includes(permName)
        ? prev.filter((p) => p !== permName)
        : [...prev, permName],
    );
  }

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="ACCESS POLICY"
        title="Role & Permission Management"
        description="Configure server-enforced capabilities for every YieldLab position."
        actions={
          <>
            <button
              type="button"
              className="button secondary"
              disabled={!dirty || saveMutation.isPending}
              onClick={() => setDraft(activeRole?.permissions ?? [])}
            >
              Reset
            </button>
            <button
              type="button"
              className="button"
              disabled={!dirty || saveMutation.isPending || !activeRole}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending ? "Saving…" : "Save permissions"}
            </button>
          </>
        }
      />

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {saveMutation.isError && <ErrorMessage error={saveMutation.error} />}

      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorMessage error={query.error} />
      ) : roles.length === 0 ? (
        <Empty title="No roles configured" />
      ) : (
        <>
          <div className="adm-role-cards" role="tablist" aria-label="Positions">
            {roles.map((role, index) => {
              const selected = role.id === activeRole?.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={`glass adm-role-card ${selected ? "is-selected" : ""}`}
                  onClick={() => {
                    setSelectedRoleId(role.id);
                    setDraft(role.permissions);
                    setToast("");
                  }}
                >
                  <i>{String(index + 1).padStart(2, "0")}</i>
                  <div>
                    <strong>{adminRoleLabel(role.name)}</strong>
                    <small>{role.permissions.length} permission(s)</small>
                  </div>
                  {selected && <StatusBadge status="active" />}
                </button>
              );
            })}
          </div>

          {activeRole && (
            <section className="glass panel">
              <div className="panel-heading">
                <div>
                  <h2>{adminRoleLabel(activeRole.name)} permissions</h2>
                  <p>{adminRoleDescription(activeRole.name)}</p>
                </div>
              </div>
              <div className="adm-perm-list">
                {permissions.map((perm) => {
                  const checked = draft.includes(perm.name);
                  const locked =
                    activeRole.name === "administrator" &&
                    perm.name === "admin";
                  return (
                    <div className="adm-perm-row" key={perm.id}>
                      <div>
                        <strong>
                          {adminPermissionLabel(perm.name)}{" "}
                          {locked && <Lock size={13} aria-hidden="true" />}
                        </strong>
                        <small>
                          {ADMIN_PERMISSION_META[perm.name]?.description ?? ""}
                        </small>
                      </div>
                      <AdminToggle
                        checked={checked}
                        disabled={locked}
                        label={`Allow ${adminPermissionLabel(perm.name)} for ${adminRoleLabel(activeRole.name)}`}
                        onChange={() => toggle(perm.name)}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
