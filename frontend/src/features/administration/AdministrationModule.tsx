import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Eye,
  EyeOff,
  History,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, post, type User } from "../../services/api";
import { modules, sectionId } from "../catalog";
import { Records } from "../Records";
import { Empty, ErrorMessage, Loading } from "../../components/glass/Feedback";
import { LiquidModal } from "../../components/glass/LiquidModal";
import { HeadingLevel } from "../../components/glass/PageTitle";
import { SearchableSelect } from "../../components/glass/SearchableSelect";
import { StatusBadge } from "../../components/glass/StatusBadge";

type RoleRow = { id: number; name: string };
type PermissionRow = { id: number; name: string };
type RolePermissionRow = { id: number; role_id: number; permission_id: number };
type UserRow = {
  id: number;
  name: string;
  email: string;
  role_id: number;
  active: boolean;
};
type FarmRow = { id: number; name: string; code?: string | null };
type FarmAccessRow = { id: number; farm_id: number; user_id: number };

const ROLE_META: Record<string, { label: string; description: string }> = {
  administrator: {
    label: "Administrator",
    description: "Full system control, users, roles, and farm settings",
  },
  farm_manager: {
    label: "Farm Manager",
    description: "Manage assigned farms, zones, blocks, cycles, and harvests",
  },
  agronomist: {
    label: "Agronomist",
    description: "Record observations, QA/QC, and verify agricultural data",
  },
  data_analyst: {
    label: "Data Analyst",
    description: "Explore datasets, train models, and evaluate predictions",
  },
  viewer: {
    label: "Viewer",
    description: "Read-only access to assigned farm records and dashboards",
  },
};

const ROLE_ORDER = [
  "administrator",
  "farm_manager",
  "agronomist",
  "data_analyst",
  "viewer",
];

const PERMISSION_META: Record<string, string> = {
  read: "Read",
  farm: "Farms & Harvests",
  observe: "Field Monitoring",
  review: "Agronomic Review",
  analyze: "Analytics & Data",
  predict: "Predictions",
  admin: "Administration",
};

const PERMISSION_ORDER = [
  "read",
  "farm",
  "observe",
  "review",
  "analyze",
  "predict",
  "admin",
];

function roleLabel(name?: string) {
  if (!name) return "Unknown position";
  return (
    ROLE_META[name]?.label ??
    name.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

function roleDescription(name?: string) {
  if (!name) return "";
  return ROLE_META[name]?.description ?? "";
}

function permissionLabel(name: string) {
  return (
    PERMISSION_META[name] ??
    name.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

function sortByOrder<T extends { name: string }>(items: T[], order: string[]) {
  return [...items].sort((a, b) => {
    const ai = order.indexOf(a.name);
    const bi = order.indexOf(b.name);
    if (ai === -1 && bi === -1) return a.name.localeCompare(b.name);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });
}

function UserModal({
  open,
  editing,
  currentUser,
  roles,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: UserRow | null;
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
  const [validationError, setValidationError] = useState("");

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
      sortByOrder(roles, ROLE_ORDER).map((role) => ({
        value: String(role.id),
        label: roleLabel(role.name),
        sublabel: roleDescription(role.name),
      })),
    [roles],
  );

  const save = useMutation({
    mutationFn: async () => {
      const trimmedName = name.trim();
      const trimmedEmail = email.trim();
      if (!trimmedName) throw new Error("Enter the user's full name.");
      if (!trimmedEmail || !trimmedEmail.includes("@")) {
        throw new Error("Enter a valid email address.");
      }
      if (!roleId) throw new Error("Select a position.");
      if (!editing && password.length < 12) {
        throw new Error("Password must be at least 12 characters.");
      }
      if (editing && password.length > 0 && password.length < 12) {
        throw new Error("New password must be at least 12 characters.");
      }

      if (editing) {
        const body: Record<string, unknown> = {
          name: trimmedName,
          email: trimmedEmail,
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
        name: trimmedName,
        email: trimmedEmail,
        password,
        role_id: Number(roleId),
      });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin-users"] });
      void client.invalidateQueries({ queryKey: ["me"] });
      onSaved(editing ? "User updated." : "User account created.");
      onClose();
    },
  });

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setValidationError("");
    if (!name.trim()) {
      setValidationError("Enter the user's full name.");
      return;
    }
    if (!email.trim() || !email.trim().includes("@")) {
      setValidationError("Enter a valid email address.");
      return;
    }
    if (!roleId) {
      setValidationError("Select a position.");
      return;
    }
    if ((!editing || password.length > 0) && password.length < 12) {
      setValidationError("Password must be at least 12 characters.");
      return;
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
          : "Create a user account and assign their position in YieldLab."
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
              onChange={(event) => setName(event.target.value)}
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
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <div className="field-stack">
            <label htmlFor="admin-user-position">
              Position <em className="req">*</em>
            </label>
            <SearchableSelect
              id="admin-user-position"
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
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                className="input-action"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {editing && (
              <small className="field-hint">
                Leave blank to keep the existing password.
              </small>
            )}
          </label>
          {editing && (
            <label>
              <span>Status</span>
              <select
                value={active ? "active" : "inactive"}
                disabled={isSelf}
                onChange={(event) => setActive(event.target.value === "active")}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          )}
        </div>
        {(validationError || save.isError) && (
          <ErrorMessage
            error={validationError ? new Error(validationError) : save.error}
          />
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

function UsersSection({ currentUser }: { currentUser: User }) {
  const [search, setSearch] = useState("");
  const [modalUser, setModalUser] = useState<UserRow | "new" | null>(null);
  const [toast, setToast] = useState("");

  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => api<UserRow[]>("/users?limit=500"),
  });
  const rolesQuery = useQuery({
    queryKey: ["admin-roles"],
    queryFn: () => api<RoleRow[]>("/roles?limit=100"),
  });

  const roleById = useMemo(
    () => new Map((rolesQuery.data ?? []).map((r) => [r.id, r])),
    [rolesQuery.data],
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = usersQuery.data ?? [];
    if (!q) return list;
    return list.filter((u) => {
      const pos = roleLabel(roleById.get(u.role_id)?.name).toLowerCase();
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        pos.includes(q)
      );
    });
  }, [usersQuery.data, roleById, search]);

  return (
    <div className="fm-section">
      <div className="page-heading">
        <div>
          <h2>User management</h2>
          <p>
            Create accounts and assign positions without dealing with internal
            IDs.
          </p>
        </div>
        <button
          type="button"
          className="button"
          onClick={() => setModalUser("new")}
        >
          <Plus size={16} /> Add User
        </button>
      </div>

      <section className="glass panel">
        <div className="fm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search name, email, or position…"
              aria-label="Search users"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>

        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}

        {usersQuery.isPending || rolesQuery.isPending ? (
          <Loading />
        ) : usersQuery.isError ? (
          <ErrorMessage error={usersQuery.error} />
        ) : rolesQuery.isError ? (
          <ErrorMessage error={rolesQuery.error} />
        ) : filteredUsers.length === 0 ? (
          <Empty title="No users found">
            Add a team member or adjust your search query.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Full name</th>
                  <th>Email</th>
                  <th>Position</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((row) => {
                  const pos = roleById.get(row.role_id)?.name;
                  return (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.name}</strong>
                      </td>
                      <td>{row.email}</td>
                      <td>
                        <span className="admin-role-pill">
                          {roleLabel(pos)}
                        </span>
                      </td>
                      <td>
                        <StatusBadge
                          status={row.active ? "active" : "inactive"}
                        />
                      </td>
                      <td className="row-actions">
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() => setModalUser(row)}
                        >
                          <Pencil size={14} /> Edit
                        </button>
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
        <UserModal
          open={modalUser !== null}
          editing={modalUser === "new" ? null : modalUser}
          currentUser={currentUser}
          roles={rolesQuery.data ?? []}
          onClose={() => setModalUser(null)}
          onSaved={(msg) => setToast(msg)}
        />
      )}
    </div>
  );
}

function RolesPermissionsSection() {
  const client = useQueryClient();
  const [toast, setToast] = useState("");
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const rolesQuery = useQuery({
    queryKey: ["admin-roles"],
    queryFn: () => api<RoleRow[]>("/roles?limit=100"),
  });
  const permsQuery = useQuery({
    queryKey: ["admin-permissions"],
    queryFn: () => api<PermissionRow[]>("/permissions?limit=100"),
  });
  const grantsQuery = useQuery({
    queryKey: ["admin-role-permissions"],
    queryFn: () => api<RolePermissionRow[]>("/role-permissions?limit=500"),
  });

  const toggleMutation = useMutation({
    mutationFn: async ({
      roleId,
      permissionId,
      existingId,
    }: {
      roleId: number;
      permissionId: number;
      existingId?: number;
      label: string;
    }) => {
      if (existingId !== undefined) {
        return api<void>(`/role-permissions/${existingId}`, {
          method: "DELETE",
        });
      }
      return post("/role-permissions", {
        role_id: roleId,
        permission_id: permissionId,
      });
    },
    onMutate: (vars) => {
      setPendingKey(`${vars.roleId}:${vars.permissionId}`);
      setToast("");
    },
    onSuccess: (_data, vars) => {
      void client.invalidateQueries({ queryKey: ["admin-role-permissions"] });
      void client.invalidateQueries({ queryKey: ["me"] });
      setToast(
        vars.existingId !== undefined
          ? `Removed ${vars.label}.`
          : `Granted ${vars.label}.`,
      );
    },
    onSettled: () => setPendingKey(null),
  });

  const orderedRoles = useMemo(
    () => sortByOrder(rolesQuery.data ?? [], ROLE_ORDER),
    [rolesQuery.data],
  );
  const orderedPerms = useMemo(
    () => sortByOrder(permsQuery.data ?? [], PERMISSION_ORDER),
    [permsQuery.data],
  );

  const grantLookup = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of grantsQuery.data ?? []) {
      map.set(`${row.role_id}:${row.permission_id}`, row.id);
    }
    return map;
  }, [grantsQuery.data]);

  return (
    <div className="fm-section">
      <div className="page-heading">
        <div>
          <h2>Roles and permissions</h2>
          <p>Configure what each position can access across YieldLab.</p>
        </div>
      </div>

      <section className="glass panel">
        {toggleMutation.isError && (
          <ErrorMessage error={toggleMutation.error} />
        )}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}

        {rolesQuery.isPending ||
        permsQuery.isPending ||
        grantsQuery.isPending ? (
          <Loading />
        ) : rolesQuery.isError ? (
          <ErrorMessage error={rolesQuery.error} />
        ) : permsQuery.isError ? (
          <ErrorMessage error={permsQuery.error} />
        ) : grantsQuery.isError ? (
          <ErrorMessage error={grantsQuery.error} />
        ) : orderedRoles.length === 0 || orderedPerms.length === 0 ? (
          <Empty title="No positions configured">
            Seed system roles and permissions to manage access.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table className="admin-matrix">
              <thead>
                <tr>
                  <th>Position</th>
                  {orderedPerms.map((perm) => (
                    <th key={perm.id}>{permissionLabel(perm.name)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {orderedRoles.map((role) => (
                  <tr key={role.id}>
                    <td className="admin-matrix-role">
                      <strong>{roleLabel(role.name)}</strong>
                      {roleDescription(role.name) && (
                        <small>{roleDescription(role.name)}</small>
                      )}
                    </td>
                    {orderedPerms.map((perm) => {
                      const key = `${role.id}:${perm.id}`;
                      const existingId = grantLookup.get(key);
                      const checked = existingId !== undefined;
                      const locked =
                        role.name === "administrator" && perm.name === "admin";
                      const permName = permissionLabel(perm.name);
                      const posName = roleLabel(role.name);
                      return (
                        <td key={perm.id} className="admin-matrix-cell">
                          <label
                            className={`admin-check ${locked ? "is-locked" : ""}`}
                            title={
                              locked
                                ? "Administrator must keep Administration access"
                                : `${checked ? "Remove" : "Allow"} ${permName} for ${posName}`
                            }
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={locked || pendingKey === key}
                              aria-label={`Allow ${permName} for ${posName}`}
                              onChange={() =>
                                toggleMutation.mutate({
                                  roleId: role.id,
                                  permissionId: perm.id,
                                  existingId,
                                  label: `${permName} for ${posName}`,
                                })
                              }
                            />
                            {locked && <Lock size={12} aria-hidden="true" />}
                          </label>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function AssignFarmAccessModal({
  open,
  users,
  rolesById,
  farms,
  onClose,
  onSaved,
}: {
  open: boolean;
  users: UserRow[];
  rolesById: Map<number, RoleRow>;
  farms: FarmRow[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const client = useQueryClient();
  const [userId, setUserId] = useState("");
  const [farmId, setFarmId] = useState("");
  const [validationError, setValidationError] = useState("");

  const userOptions = useMemo(
    () =>
      users.map((u) => ({
        value: String(u.id),
        label: u.name,
        sublabel: `${u.email} · ${roleLabel(rolesById.get(u.role_id)?.name)}`,
      })),
    [users, rolesById],
  );

  const farmOptions = useMemo(
    () =>
      farms.map((f) => ({
        value: String(f.id),
        label: f.name,
        sublabel: f.code ?? undefined,
      })),
    [farms],
  );

  const save = useMutation({
    mutationFn: () =>
      post("/farm-access", {
        user_id: Number(userId),
        farm_id: Number(farmId),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin-farm-access"] });
      onSaved("Farm access assigned.");
      onClose();
    },
  });

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setValidationError("");
    if (!userId || !farmId) {
      setValidationError("Select both a user and a farm.");
      return;
    }
    save.mutate();
  }

  return (
    <LiquidModal
      open={open}
      onClose={onClose}
      dirty={Boolean(userId || farmId)}
      size="md"
      title="Assign farm access"
      subtitle="Grant a team member access to a specific farm."
    >
      <form className="fm-form" onSubmit={handleSubmit}>
        <div className="form-grid admin-assign-grid">
          <div className="field-stack">
            <label htmlFor="admin-access-user">
              User <em className="req">*</em>
            </label>
            <SearchableSelect
              id="admin-access-user"
              label="User"
              required
              value={userId}
              options={userOptions}
              onChange={setUserId}
              placeholder="Select a user…"
            />
          </div>
          <div className="field-stack">
            <label htmlFor="admin-access-farm">
              Farm <em className="req">*</em>
            </label>
            <SearchableSelect
              id="admin-access-farm"
              label="Farm"
              required
              value={farmId}
              options={farmOptions}
              onChange={setFarmId}
              placeholder="Select a farm…"
            />
          </div>
        </div>
        {(validationError || save.isError) && (
          <ErrorMessage
            error={validationError ? new Error(validationError) : save.error}
          />
        )}
        <div className="actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button" disabled={save.isPending}>
            {save.isPending ? "Assigning…" : "Assign access"}
          </button>
        </div>
      </form>
    </LiquidModal>
  );
}

function FarmAccessSection() {
  const client = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [toast, setToast] = useState("");

  const accessQuery = useQuery({
    queryKey: ["admin-farm-access"],
    queryFn: () => api<FarmAccessRow[]>("/farm-access?limit=500"),
  });
  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => api<UserRow[]>("/users?limit=500"),
  });
  const rolesQuery = useQuery({
    queryKey: ["admin-roles"],
    queryFn: () => api<RoleRow[]>("/roles?limit=100"),
  });
  const farmsQuery = useQuery({
    queryKey: ["admin-farms"],
    queryFn: () => api<FarmRow[]>("/farms?limit=500"),
  });

  const removeMutation = useMutation({
    mutationFn: (id: number) =>
      api<void>(`/farm-access/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin-farm-access"] });
      setToast("Farm access removed.");
    },
  });

  const usersById = useMemo(
    () => new Map((usersQuery.data ?? []).map((u) => [u.id, u])),
    [usersQuery.data],
  );
  const rolesById = useMemo(
    () => new Map((rolesQuery.data ?? []).map((r) => [r.id, r])),
    [rolesQuery.data],
  );
  const farmsById = useMemo(
    () => new Map((farmsQuery.data ?? []).map((f) => [f.id, f])),
    [farmsQuery.data],
  );

  const loading =
    accessQuery.isPending ||
    usersQuery.isPending ||
    rolesQuery.isPending ||
    farmsQuery.isPending;

  return (
    <div className="fm-section">
      <div className="page-heading">
        <div>
          <h2>Farm access</h2>
          <p>
            Control which farms each non-administrator user can view or manage.
          </p>
        </div>
        <button
          type="button"
          className="button"
          onClick={() => setModalOpen(true)}
        >
          <Plus size={16} /> Assign Farm Access
        </button>
      </div>

      <section className="glass panel">
        {removeMutation.isError && (
          <ErrorMessage error={removeMutation.error} />
        )}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}

        {loading ? (
          <Loading />
        ) : accessQuery.isError ? (
          <ErrorMessage error={accessQuery.error} />
        ) : (accessQuery.data ?? []).length === 0 ? (
          <Empty title="No farm assignments yet">
            Assign users to specific farms to scope their workspace access.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Position</th>
                  <th>Farm</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(accessQuery.data ?? []).map((row) => {
                  const account = usersById.get(row.user_id);
                  const farm = farmsById.get(row.farm_id);
                  const roleName = account
                    ? rolesById.get(account.role_id)?.name
                    : undefined;
                  return (
                    <tr key={row.id}>
                      <td>
                        <div className="admin-cell-stack">
                          <strong>{account?.name ?? "Unknown user"}</strong>
                          {account?.email && <small>{account.email}</small>}
                        </div>
                      </td>
                      <td>
                        <span className="admin-role-pill">
                          {roleLabel(roleName)}
                        </span>
                      </td>
                      <td>
                        <div className="admin-cell-stack">
                          <strong>{farm?.name ?? "Unknown farm"}</strong>
                          {farm?.code && <small>{farm.code}</small>}
                        </div>
                      </td>
                      <td className="row-actions">
                        <button
                          type="button"
                          className="button secondary"
                          disabled={removeMutation.isPending}
                          onClick={() => removeMutation.mutate(row.id)}
                        >
                          <Trash2 size={14} /> Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen && (
        <AssignFarmAccessModal
          open={modalOpen}
          users={usersQuery.data ?? []}
          rolesById={rolesById}
          farms={farmsQuery.data ?? []}
          onClose={() => setModalOpen(false)}
          onSaved={(msg) => setToast(msg)}
        />
      )}
    </div>
  );
}

const TAB_ICONS: Record<string, typeof Users> = {
  users: Users,
  roles: ShieldCheck,
  "farm-access": KeyRound,
  audit: History,
  settings: SlidersHorizontal,
};

export function AdministrationModule({ user }: { user: User }) {
  const adminModule = modules.find((m) => m.route === "/administration")!;
  const location = useLocation();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const tabList = useRef<HTMLDivElement>(null);
  const activeIndex = Math.max(
    0,
    adminModule.pages.findIndex(
      (page) => "#" + sectionId(page) === location.hash,
    ),
  );
  const activePage = adminModule.pages[activeIndex];
  const activeId = sectionId(activePage);
  const prevIndexRef = useRef(activeIndex);
  const direction = activeIndex >= prevIndexRef.current ? 1 : -1;

  useEffect(() => {
    prevIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    const list = tabList.current;
    const tab = list?.querySelector<HTMLButtonElement>(
      '[aria-selected="true"]',
    );
    if (!list || !tab) return;
    const bounds = list.getBoundingClientRect();
    const selected = tab.getBoundingClientRect();
    if (selected.left < bounds.left) {
      list.scrollLeft -= bounds.left - selected.left + 8;
    } else if (selected.right > bounds.right) {
      list.scrollLeft += selected.right - bounds.right + 8;
    }
  }, [activeId]);

  function selectTab(index: number) {
    const page = adminModule.pages[index];
    if (page === activePage) return;
    navigate({
      pathname: adminModule.route,
      search: location.search,
      hash: sectionId(page),
    });
  }

  function handleTabKey(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const last = adminModule.pages.length - 1;
    const positions: Record<string, number> = {
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowRight: index === last ? 0 : index + 1,
      Home: 0,
      End: last,
    };
    const next = positions[event.key];
    if (typeof next !== "number") return;
    event.preventDefault();
    tabList.current
      ?.querySelectorAll("button")
      [next]?.focus({ preventScroll: true });
    selectTab(next);
  }

  const sections: Partial<Record<string, ReactNode>> = {
    users: <UsersSection currentUser={user} />,
    roles: <RolesPermissionsSection />,
    "farm-access": <FarmAccessSection />,
  };
  const content = sections[activeId] ?? (
    <Records key={activePage.route} page={activePage} user={user} />
  );

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Administration</h1>
          <p>
            Manage team accounts, positions, permissions, farm assignments, and
            system settings.
          </p>
        </div>
      </div>
      <div
        className="admin-tabs glass"
        ref={tabList}
        role="tablist"
        aria-label="Administration sections"
      >
        {adminModule.pages.map((page, index) => {
          const id = sectionId(page);
          const selected = page === activePage;
          const Icon = TAB_ICONS[id] ?? SlidersHorizontal;
          return (
            <button
              type="button"
              key={page.route}
              id={"admin-tab-" + id}
              role="tab"
              aria-selected={selected}
              aria-controls={"admin-panel-" + id}
              className={selected ? "admin-tab is-active" : "admin-tab"}
              tabIndex={selected ? 0 : -1}
              onKeyDown={(event) => handleTabKey(event, index)}
              onClick={() => selectTab(index)}
            >
              {selected && (
                <motion.span
                  layoutId="admin-tab-slider"
                  className="admin-tab-slider"
                  aria-hidden="true"
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 380, damping: 32 }
                  }
                />
              )}
              <Icon size={15} aria-hidden="true" />
              <span>{page.label}</span>
            </button>
          );
        })}
      </div>
      <HeadingLevel.Provider value="h2">
        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={activeId}
            id={"admin-panel-" + activeId}
            role="tabpanel"
            aria-labelledby={"admin-tab-" + activeId}
            className="admin-tab-panel"
            tabIndex={0}
            initial={reduceMotion ? false : { opacity: 0, x: direction * 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, x: -direction * 18 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {content}
          </motion.section>
        </AnimatePresence>
      </HeadingLevel.Provider>
    </>
  );
}
