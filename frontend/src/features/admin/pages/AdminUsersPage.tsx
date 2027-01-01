import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  Users,
  UserX,
} from "lucide-react";
import { api, post, type User } from "../../../services/api";
import {
  Empty,
  ErrorMessage,
  Loading,
} from "../../../components/glass/Feedback";
import { LiquidModal } from "../../../components/glass/LiquidModal";
import { SearchableSelect } from "../../../components/glass/SearchableSelect";
import { StatusBadge } from "../../../components/glass/StatusBadge";
import {
  AdminDrawer,
  AdminKpiCard,
  AdminPageHeader,
  adminRoleDescription,
  adminRoleLabel,
  formatShortDate,
} from "../AdminPrimitives";

type RoleRow = { id: number; name: string };
type FarmRow = { id: number; name: string; code?: string | null };
type AdminUserRow = {
  id: number;
  name: string;
  email: string;
  role_id: number;
  role: string;
  active: boolean;
  pending_approval?: boolean;
  registration_note?: string | null;
  requested_at?: string | null;
  status: "Pending" | "Active" | "Suspended";
  created_at: string | null;
  last_active_at: string | null;
  farms: {
    access_id: number;
    id: number;
    name: string;
    code?: string | null;
  }[];
};

const ROLE_ORDER = [
  "administrator",
  "farm_manager",
  "agronomist",
  "field_worker",
  "harvest_team",
  "data_analyst",
  "viewer",
];

function UserFormModal({
  open,
  editing,
  currentUser,
  roles,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: AdminUserRow | null;
  currentUser: User;
  roles: RoleRow[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const client = useQueryClient();
  const isSelf = editing !== null && editing.id === currentUser.id;
  const [name, setName] = useState(editing?.name ?? "");
  const [email, setEmail] = useState(editing?.email ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [roleId, setRoleId] = useState(
    editing ? String(editing.role_id) : String(roles[0]?.id ?? ""),
  );
  const [active, setActive] = useState(editing ? editing.active : true);
  const [err, setErr] = useState("");

  const dirty =
    editing === null
      ? Boolean(name.trim() || email.trim() || password)
      : name !== editing.name ||
        email !== editing.email ||
        roleId !== String(editing.role_id) ||
        active !== editing.active ||
        password.length > 0;

  const roleOptions = useMemo(
    () =>
      [...roles]
        .sort((a, b) => {
          const ai = ROLE_ORDER.indexOf(a.name);
          const bi = ROLE_ORDER.indexOf(b.name);
          return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
        })
        .map((r) => ({
          value: String(r.id),
          label: adminRoleLabel(r.name),
          sublabel: adminRoleDescription(r.name),
        })),
    [roles],
  );

  const save = useMutation({
    mutationFn: () => {
      if (editing) {
        const body: Record<string, unknown> = {
          name: name.trim(),
          email: email.trim(),
          role_id: Number(roleId),
          active,
        };
        if (password.length > 0) body.password = password;
        return api(`/users/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
      }
      return post("/users", {
        name: name.trim(),
        email: email.trim(),
        password,
        role_id: Number(roleId),
      });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin-users"] });
      void client.invalidateQueries({ queryKey: ["admin-overview"] });
      void client.invalidateQueries({ queryKey: ["me"] });
      onSaved(editing ? "User updated." : "User account created.");
      onClose();
    },
  });

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErr("");
    if (!name.trim()) return setErr("Enter the user's full name.");
    if (!email.trim().includes("@"))
      return setErr("Enter a valid email address.");
    if (!roleId) return setErr("Select a position.");
    if ((!editing || password.length > 0) && password.length < 12) {
      return setErr("Password must be at least 12 characters.");
    }
    save.mutate();
  }

  return (
    <LiquidModal
      open={open}
      onClose={onClose}
      dirty={dirty}
      size="md"
      title={editing ? "Edit user" : "Add user"}
      subtitle={
        editing
          ? "Update account details, assigned position, or status."
          : "Create a team account and assign their YieldLab position."
      }
    >
      <form className="fm-form" onSubmit={handleSubmit}>
        <div className="form-grid admin-user-grid">
          <label>
            <span>
              Full name <em className="req">*</em>
            </span>
            <input
              type="text"
              required
              autoComplete="off"
              placeholder="e.g., Sokha Meas"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            <span>
              Email <em className="req">*</em>
            </span>
            <input
              type="email"
              required
              autoComplete="off"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <div className="field-stack">
            <label htmlFor="adm-user-pos">
              Position <em className="req">*</em>
            </label>
            <SearchableSelect
              id="adm-user-pos"
              label="Position"
              required
              disabled={isSelf}
              value={roleId}
              options={roleOptions}
              onChange={setRoleId}
              placeholder="Select a position…"
              helperText={
                isSelf
                  ? "Your current Administrator position must remain active."
                  : undefined
              }
            />
          </div>
          <label>
            <span>
              {editing ? "New password" : "Password"}{" "}
              {!editing && <em className="req">*</em>}
            </span>
            <div className="admin-password-box">
              <input
                type={showPassword ? "text" : "password"}
                required={!editing}
                minLength={12}
                autoComplete="new-password"
                placeholder={
                  editing
                    ? "Leave blank to keep current password"
                    : "Minimum 12 characters"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="input-action"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </label>
          {editing && (
            <label>
              <span>Status</span>
              <select
                value={active ? "active" : "inactive"}
                disabled={isSelf}
                onChange={(e) => setActive(e.target.value === "active")}
              >
                <option value="active">Active</option>
                <option value="inactive">Suspended</option>
              </select>
            </label>
          )}
        </div>
        {(err || save.isError) && (
          <ErrorMessage error={err ? new Error(err) : save.error} />
        )}
        <div className="actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button" disabled={save.isPending}>
            {save.isPending
              ? "Saving…"
              : editing
                ? "Save changes"
                : "Create user"}
          </button>
        </div>
      </form>
    </LiquidModal>
  );
}

export function AdminUsersPage({ currentUser }: { currentUser: User }) {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [modalUser, setModalUser] = useState<AdminUserRow | "new" | null>(null);
  const [drawerUser, setDrawerUser] = useState<AdminUserRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRow | null>(null);
  const [farmToAssign, setFarmToAssign] = useState("");
  const [toast, setToast] = useState("");

  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => api<AdminUserRow[]>("/admin/users"),
  });
  const rolesQuery = useQuery({
    queryKey: ["admin-roles"],
    queryFn: () => api<RoleRow[]>("/roles?limit=100"),
  });
  const farmsQuery = useQuery({
    queryKey: ["admin-farms"],
    queryFn: () => api<FarmRow[]>("/farms?limit=500"),
  });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["admin-users"] });
    void client.invalidateQueries({ queryKey: ["admin-overview"] });
  };

  const toggleStatus = useMutation({
    mutationFn: (u: AdminUserRow) =>
      post(`/admin/users/${u.id}/${u.active ? "suspend" : "activate"}`),
    onSuccess: (_d, u) => {
      refresh();
      setToast(u.active ? `${u.name} suspended.` : `${u.name} reactivated.`);
      setDrawerUser(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      api<void>(`/admin/users/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setToast("User account deleted.");
      setDeleteTarget(null);
      setDrawerUser(null);
    },
  });

  const assignFarm = useMutation({
    mutationFn: ({ userId, farmId }: { userId: number; farmId: number }) =>
      post("/farm-access", { user_id: userId, farm_id: farmId }),
    onSuccess: () => {
      refresh();
      setFarmToAssign("");
      setToast("Farm access granted.");
    },
  });

  const removeFarm = useMutation({
    mutationFn: (accessId: number) =>
      api<void>(`/farm-access/${accessId}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setToast("Farm access removed.");
    },
  });

  const approveUser = useMutation({
    mutationFn: ({ userId, farmId }: { userId: number; farmId?: string }) =>
      post(`/admin/users/${userId}/approve`, {
        farm_ids: farmId ? [Number(farmId)] : [],
      }),
    onSuccess: () => {
      refresh();
      setToast("Account approved and activated.");
    },
  });

  const rejectUser = useMutation({
    mutationFn: (userId: number) => post(`/admin/users/${userId}/reject`),
    onSuccess: () => {
      refresh();
      setToast("Account request rejected and removed.");
    },
  });

  const [pendingFarmByUser, setPendingFarmByUser] = useState<
    Record<number, string>
  >({});

  const users = usersQuery.data ?? [];
  const pendingUsers = users.filter((u) => u.pending_approval);
  const activeCount = users.filter((u) => u.active).length;
  const suspendedCount = users.filter(
    (u) => !u.active && !u.pending_approval,
  ).length;
  const adminCount = users.filter((u) => u.role === "administrator").length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const hay =
        `${u.name} ${u.email} ${adminRoleLabel(u.role)}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter && u.status.toLowerCase() !== statusFilter) return false;
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  const liveDrawerUser = drawerUser
    ? (users.find((u) => u.id === drawerUser.id) ?? null)
    : null;

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="ACCESS MANAGEMENT"
        title="User Management"
        description="Add team members, assign agricultural positions, manage farm access, and suspend or remove accounts."
        actions={
          <button
            type="button"
            className="button"
            onClick={() => setModalUser("new")}
          >
            <Plus size={16} /> Add User
          </button>
        }
      />

      <div className="adm-kpi-grid">
        <AdminKpiCard
          label="Total Users"
          value={users.length}
          hint="All registered accounts"
          icon={<Users size={16} />}
        />
        <AdminKpiCard
          label="Active"
          value={activeCount}
          hint="Can sign in now"
          icon={<UserCheck size={16} />}
        />
        <AdminKpiCard
          label="Pending Approval"
          value={pendingUsers.length}
          hint={
            pendingUsers.length > 0
              ? "Awaiting admin review"
              : `${suspendedCount} suspended`
          }
          icon={<UserX size={16} />}
          tone={pendingUsers.length > 0 ? "amber" : "green"}
        />
        <AdminKpiCard
          label="Administrators"
          value={adminCount}
          hint="Full system control"
          icon={<Lock size={16} />}
          tone="blue"
        />
      </div>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {toggleStatus.isError && <ErrorMessage error={toggleStatus.error} />}
      {deleteMutation.isError && <ErrorMessage error={deleteMutation.error} />}
      {approveUser.isError && <ErrorMessage error={approveUser.error} />}
      {rejectUser.isError && <ErrorMessage error={rejectUser.error} />}

      {pendingUsers.length > 0 && (
        <section className="glass panel adm-pending-panel">
          <div className="panel-heading">
            <div>
              <h2>Pending Account Requests ({pendingUsers.length})</h2>
              <p>
                Review self-registered staff requests, optionally assign an
                initial farm, and approve or reject access.
              </p>
            </div>
            <StatusBadge status="pending" />
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Requested Position</th>
                  <th>Note</th>
                  <th>Assign Farm (optional)</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pendingUsers.map((req) => (
                  <tr key={req.id}>
                    <td>
                      <div className="admin-cell-stack">
                        <strong>{req.name}</strong>
                        <small>{req.email}</small>
                      </div>
                    </td>
                    <td>
                      <span className="admin-role-pill">
                        {adminRoleLabel(req.role)}
                      </span>
                    </td>
                    <td>{req.registration_note || "—"}</td>
                    <td>
                      <select
                        aria-label={`Initial farm for ${req.name}`}
                        value={pendingFarmByUser[req.id] ?? ""}
                        onChange={(e) =>
                          setPendingFarmByUser((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                      >
                        <option value="">Assign later</option>
                        {(farmsQuery.data ?? []).map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="row-actions">
                      <button
                        type="button"
                        className="button btn-sm"
                        disabled={approveUser.isPending}
                        onClick={() =>
                          approveUser.mutate({
                            userId: req.id,
                            farmId: pendingFarmByUser[req.id],
                          })
                        }
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="button secondary btn-sm"
                        disabled={rejectUser.isPending}
                        onClick={() => rejectUser.mutate(req.id)}
                      >
                        Reject
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="glass panel">
        <div className="fm-toolbar adm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search name, email, or position…"
              aria-label="Search users"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="adm-filter-row">
            <select
              aria-label="Filter by position"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">All positions</option>
              {ROLE_ORDER.map((r) => (
                <option key={r} value={r}>
                  {adminRoleLabel(r)}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>

        {usersQuery.isPending || rolesQuery.isPending ? (
          <Loading />
        ) : usersQuery.isError ? (
          <ErrorMessage error={usersQuery.error} />
        ) : filtered.length === 0 ? (
          <Empty title="No matching users">
            Add a team member or adjust your search filters.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Full name</th>
                  <th>Email</th>
                  <th>Position</th>
                  <th>Assigned farms</th>
                  <th>Status</th>
                  <th>Last active</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const isSelf = row.id === currentUser.id;
                  return (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.name}</strong>
                      </td>
                      <td>{row.email}</td>
                      <td>
                        <span className="admin-role-pill">
                          {adminRoleLabel(row.role)}
                        </span>
                      </td>
                      <td>
                        {row.role === "administrator"
                          ? "All farms"
                          : row.farms.length > 0
                            ? `${row.farms.length} farm(s)`
                            : "None"}
                      </td>
                      <td>
                        <StatusBadge
                          status={
                            row.pending_approval
                              ? "pending"
                              : row.active
                                ? "active"
                                : "inactive"
                          }
                        />
                      </td>
                      <td>{formatShortDate(row.last_active_at)}</td>
                      <td className="row-actions">
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() => setDrawerUser(row)}
                        >
                          Manage
                        </button>
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() => setModalUser(row)}
                        >
                          <Pencil size={14} /> Edit
                        </button>
                        {!isSelf && (
                          <>
                            <button
                              type="button"
                              className="button secondary"
                              onClick={() => toggleStatus.mutate(row)}
                            >
                              {row.active ? "Suspend" : "Activate"}
                            </button>
                            <button
                              type="button"
                              className="button secondary"
                              aria-label={`Delete ${row.name}`}
                              onClick={() => setDeleteTarget(row)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalUser !== null && (
        <UserFormModal
          open={modalUser !== null}
          editing={modalUser === "new" ? null : modalUser}
          currentUser={currentUser}
          roles={rolesQuery.data ?? []}
          onClose={() => setModalUser(null)}
          onSaved={(msg) => setToast(msg)}
        />
      )}

      <AdminDrawer
        open={Boolean(liveDrawerUser)}
        title={liveDrawerUser?.name ?? "User details"}
        subtitle={liveDrawerUser?.email}
        onClose={() => {
          setDrawerUser(null);
          setFarmToAssign("");
        }}
      >
        {liveDrawerUser && (
          <div className="adm-drawer-stack">
            <div className="adm-kv">
              <span>Position</span>
              <strong>{adminRoleLabel(liveDrawerUser.role)}</strong>
            </div>
            <div className="adm-kv">
              <span>Status</span>
              <StatusBadge
                status={liveDrawerUser.active ? "active" : "inactive"}
              />
            </div>
            <div className="adm-kv">
              <span>Created</span>
              <strong>{formatShortDate(liveDrawerUser.created_at)}</strong>
            </div>
            <div className="adm-kv">
              <span>Last active</span>
              <strong>{formatShortDate(liveDrawerUser.last_active_at)}</strong>
            </div>

            <div className="adm-divider" />
            <h3>Assigned farm access</h3>
            {liveDrawerUser.role === "administrator" ? (
              <p className="field-hint">
                Administrators automatically have access to all farms.
              </p>
            ) : (
              <>
                {liveDrawerUser.farms.length === 0 ? (
                  <p className="field-hint">No farms assigned yet.</p>
                ) : (
                  <ul className="adm-chip-list">
                    {liveDrawerUser.farms.map((farm) => (
                      <li key={farm.access_id}>
                        <span>
                          <strong>{farm.name}</strong>
                          {farm.code && <small> · {farm.code}</small>}
                        </span>
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() => removeFarm.mutate(farm.access_id)}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="adm-assign-inline">
                  <SearchableSelect
                    label="Assign farm"
                    value={farmToAssign}
                    onChange={setFarmToAssign}
                    placeholder="Select farm to assign…"
                    options={(farmsQuery.data ?? [])
                      .filter(
                        (f) => !liveDrawerUser.farms.some((x) => x.id === f.id),
                      )
                      .map((f) => ({
                        value: String(f.id),
                        label: f.name,
                        sublabel: f.code ?? undefined,
                      }))}
                  />
                  <button
                    type="button"
                    className="button"
                    disabled={!farmToAssign || assignFarm.isPending}
                    onClick={() =>
                      assignFarm.mutate({
                        userId: liveDrawerUser.id,
                        farmId: Number(farmToAssign),
                      })
                    }
                  >
                    Assign
                  </button>
                </div>
                {assignFarm.isError && (
                  <ErrorMessage error={assignFarm.error} />
                )}
              </>
            )}

            <div className="adm-divider" />
            <div className="actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setModalUser(liveDrawerUser)}
              >
                <Pencil size={14} /> Edit account
              </button>
              {liveDrawerUser.id !== currentUser.id && (
                <>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => toggleStatus.mutate(liveDrawerUser)}
                  >
                    {liveDrawerUser.active ? "Suspend" : "Activate"}
                  </button>
                  <button
                    type="button"
                    className="button danger"
                    onClick={() => setDeleteTarget(liveDrawerUser)}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </AdminDrawer>

      <LiquidModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        size="md"
        title="Delete user account"
        subtitle="Users with historical audit, job, or import records must be suspended instead."
      >
        <div className="adm-confirm">
          <ShieldAlert size={22} aria-hidden="true" />
          <p>
            Permanently delete <strong>{deleteTarget?.name}</strong> (
            {deleteTarget?.email})? This removes their login and farm access
            assignments.
          </p>
        </div>
        {deleteMutation.isError && (
          <ErrorMessage error={deleteMutation.error} />
        )}
        <div className="actions">
          <button
            type="button"
            className="button secondary"
            onClick={() => setDeleteTarget(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="button danger"
            disabled={deleteMutation.isPending}
            onClick={() =>
              deleteTarget && deleteMutation.mutate(deleteTarget.id)
            }
          >
            {deleteMutation.isPending ? "Deleting…" : "Delete account"}
          </button>
        </div>
      </LiquidModal>
    </div>
  );
}
