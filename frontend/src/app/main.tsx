import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  BrainCircuit,
  ClipboardCheck,
  Database,
  DatabaseBackup,
  FileBarChart,
  History,
  LayoutDashboard,
  Leaf,
  LogOut,
  Map,
  Menu,
  PanelLeftClose,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import {
  api,
  ApiError,
  post,
  type User,
  type RecordRow,
} from "../services/api";
import { useWorkspace } from "../stores/workspace";
import {
  modules,
  sectionId,
  sectionUrl,
  type Page,
  type WorkspaceModule,
} from "../features/catalog";
import { Dashboard } from "../features/Dashboard";
import { AdministrationModule } from "../features/administration/AdministrationModule";
import { AdminDashboardPage } from "../features/admin/pages/AdminDashboardPage";
import { AdminUsersPage } from "../features/admin/pages/AdminUsersPage";
import { AdminRolesPage } from "../features/admin/pages/AdminRolesPage";
import { AdminImportExportPage } from "../features/admin/pages/AdminImportExportPage";
import { AdminValidationPage } from "../features/admin/pages/AdminValidationPage";
import { AdminQaqcPage } from "../features/admin/pages/AdminQaqcPage";
import { AdminAuditPage } from "../features/admin/pages/AdminAuditPage";
import { AdminSettingsPage } from "../features/admin/pages/AdminSettingsPage";
import { AdminBackupsPage } from "../features/admin/pages/AdminBackupsPage";
import { FarmManagementModule } from "../features/farm-management/FarmManagementModule";
import { FieldWorkerWorkspace } from "../features/operations/FieldWorkerWorkspace";
import { HarvestTeamWorkspace } from "../features/operations/HarvestTeamWorkspace";
import { AgronomistWorkspace } from "../features/operations/AgronomistWorkspace";
import { AiYieldStudioPage } from "../features/ml/AiYieldStudioPage";
import { SignIn } from "../features/LoginPage";
import {
  Analytics,
  Import,
  Predictions,
  Training,
  WeatherImpact,
} from "../features/Workflows";
import { readable, Records } from "../features/Records";
import { Brand } from "../components/Brand";
import { ThemeToggle } from "../components/ThemeToggle";
import { Empty, ErrorMessage, Loading } from "../components/glass/Feedback";
import { HeadingLevel } from "../components/glass/PageTitle";
import "../styles/app.css";

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 3_000 } },
});

const ADMIN_NAV = [
  { title: "Admin Dashboard", route: "/", icon: LayoutDashboard },
  { title: "User Management", route: "/admin/users", icon: Users },
  {
    title: "Role & Permission Management",
    route: "/admin/roles",
    icon: ShieldCheck,
  },
  { title: "Farm Configuration", route: "/farm-management", icon: Map },
  { title: "AI Yield & ML Studio", route: "/ai-studio", icon: BrainCircuit },
  {
    title: "Data Import & Export",
    route: "/admin/import-export",
    icon: ArrowLeftRight,
  },
  {
    title: "Data Validation",
    route: "/admin/validation",
    icon: ClipboardCheck,
  },
  {
    title: "QA/QC Configuration",
    route: "/admin/qaqc",
    icon: SlidersHorizontal,
  },
  { title: "Audit Logs", route: "/admin/audit", icon: History },
  { title: "System Settings", route: "/admin/settings", icon: Settings },
  { title: "Backup & Recovery", route: "/admin/backups", icon: DatabaseBackup },
];

const FIELD_WORKER_NAV = [
  { title: "Field Observations", route: "/", icon: Leaf },
  { title: "Farm Management", route: "/farm-management", icon: Map },
  { title: "Farm Overview", route: "/overview", icon: LayoutDashboard },
];

const HARVEST_TEAM_NAV = [
  { title: "Harvest Logging", route: "/", icon: Scale },
  { title: "Farm Management", route: "/farm-management", icon: Map },
  { title: "Farm Overview", route: "/overview", icon: LayoutDashboard },
];

const AGRONOMIST_NAV = [
  { title: "QA/QC & Reviews", route: "/", icon: ClipboardCheck },
  { title: "Field Observations", route: "/ops/field", icon: Leaf },
  { title: "Harvest Logging", route: "/ops/harvest", icon: Scale },
  { title: "AI Yield & ML Studio", route: "/ai-studio", icon: BrainCircuit },
];

const FARM_MANAGER_NAV = [
  { title: "Farm Overview", route: "/", icon: LayoutDashboard },
  { title: "Farm Management", route: "/farm-management", icon: Map },
  { title: "Field Observations", route: "/ops/field", icon: Leaf },
  { title: "Harvest Logging", route: "/ops/harvest", icon: Scale },
  { title: "AI Yield & ML Studio", route: "/ai-studio", icon: BrainCircuit },
];

const ANALYST_NAV = [
  { title: "AI Yield & ML Studio", route: "/", icon: BrainCircuit },
  {
    title: "Agricultural Analytics",
    route: "/agricultural-analytics",
    icon: BarChart3,
  },
  { title: "Data Management", route: "/data-management", icon: Database },
  { title: "Reports", route: "/reports", icon: FileBarChart },
];

const groups: Record<string, string> = {
  "/historical": "date",
  "/zone-comparison": "zone",
  "/block-comparison": "block",
  "/crop-performance": "crop",
};

function Content({ page, user }: { page: Page; user: User }) {
  if (page.route.startsWith("/predict/"))
    return <Predictions user={user} route={page.route} title={page.label} />;
  if (page.route === "/import") return <Import user={user} />;
  if (page.route === "/weather-impact") return <WeatherImpact />;
  if (page.route === "/training") return <Training user={user} />;
  if (groups[page.route])
    return <Analytics title={page.label} group={groups[page.route]} />;
  if (page.resource)
    return <Records key={page.route} page={page} user={user} />;
  return <Empty title="Page not found" />;
}

function ModulePage({ module, user }: { module: WorkspaceModule; user: User }) {
  if (module.route === "/") return <Dashboard />;
  if (module.route === "/farm-management")
    return <FarmManagementModule user={user} />;
  if (module.route === "/administration")
    return <AdministrationModule user={user} />;

  return (
    <>
      <div className="page-heading">
        <h1>{module.title}</h1>
      </div>
      <nav className="module-links" aria-label="On this page">
        {module.pages.map((page) => (
          <a
            key={page.route}
            href={"#" + sectionId(page)}
            className="button secondary"
          >
            {page.label}
          </a>
        ))}
      </nav>
      <HeadingLevel.Provider value="h2">
        {module.pages.map((page) => (
          <section
            key={page.route}
            id={sectionId(page)}
            aria-label={page.label}
            tabIndex={-1}
            className="module-section"
          >
            <Content page={page} user={user} />
          </section>
        ))}
      </HeadingLevel.Provider>
    </>
  );
}

const SWITCHABLE_ROLES = [
  { value: "", label: "Administrator (Full)" },
  { value: "farm_manager", label: "Farm Manager" },
  { value: "agronomist", label: "Agronomist" },
  { value: "field_worker", label: "Field Worker" },
  { value: "harvest_team", label: "Harvest Team" },
  { value: "data_analyst", label: "Data Analyst" },
  { value: "viewer", label: "Viewer" },
] as const;

function Shell({ user }: { user: User }) {
  const location = useLocation();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const reduceMotion = useReducedMotion();
  const { collapsed, collapse, clear, viewAsRole, setViewAsRole } =
    useWorkspace();
  const [mobile, setMobile] = useState(false);
  const [panel, setPanel] = useState("");
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const isAdmin = user.role === "administrator";
  const effectiveRole = isAdmin && viewAsRole ? viewAsRole : user.role;
  const effectiveIsAdmin = effectiveRole === "administrator";
  const permittedModules = modules.filter(
    (group) =>
      group.title !== "Administration" || user.permissions.includes("admin"),
  );
  const roleNav = user.demo
    ? null
    : effectiveRole === "administrator"
      ? ADMIN_NAV
      : effectiveRole === "field_worker"
        ? FIELD_WORKER_NAV
        : effectiveRole === "harvest_team"
          ? HARVEST_TEAM_NAV
          : effectiveRole === "agronomist"
            ? AGRONOMIST_NAV
            : effectiveRole === "farm_manager"
              ? FARM_MANAGER_NAV
              : effectiveRole === "data_analyst"
                ? ANALYST_NAV
                : null;
  const sidebarItems = roleNav ?? permittedModules;
  const current =
    sidebarItems.find((item) => item.route === location.pathname) ??
    permittedModules.find((group) => group.route === location.pathname);
  const searchTerm = search.trim().toLowerCase();
  const matches = roleNav
    ? sidebarItems
        .map((item) => ({ label: item.title, route: item.route }))
        .filter((item) => item.label.toLowerCase().includes(searchTerm))
    : permittedModules
        .flatMap((group) => [
          { label: group.title, route: group.route },
          ...(searchTerm
            ? group.pages.map((page) => ({
                label: page.label,
                route: sectionUrl(group, page),
              }))
            : []),
        ])
        .filter((item) => item.label.toLowerCase().includes(searchTerm));
  const logout = useMutation({
    mutationFn: () => post("/auth/logout"),
    onSuccess: () => {
      clear();
      cache.setQueryData(["me"], null);
      cache.removeQueries({ predicate: (query) => query.queryKey[0] !== "me" });
      navigate("/");
    },
  });
  const alerts = useQuery({
    queryKey: ["alerts-top"],
    queryFn: () => api<RecordRow[]>("/alerts?limit=6"),
    enabled: panel === "notifications",
  });
  useEffect(() => {
    setMobile(false);
    setPanel("");
    setSearch("");
    setSearchOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!searchOpen) return;
    searchInputRef.current?.focus();
    const handleOutside = (event: MouseEvent) => {
      if (
        searchWrapRef.current &&
        !searchWrapRef.current.contains(event.target as Node)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [searchOpen]);
  useEffect(() => {
    if (
      !location.hash ||
      location.pathname === "/administration" ||
      location.pathname === "/farm-management"
    ) {
      window.scrollTo(0, 0);
      return;
    }
    const section = document.getElementById(location.hash.slice(1));
    section?.focus({ preventScroll: true });
    section?.scrollIntoView();
  }, [location.pathname, location.hash]);
  const togglePanel = (name: string) =>
    setPanel((old) => (old === name ? "" : name));
  const closeNavigation = () => {
    setMobile(false);
    menuButton.current?.focus();
  };
  return (
    <div
      className={"shell " + (collapsed ? "collapsed" : "")}
      onKeyDown={(event) => {
        if (event.key === "Escape" && mobile) closeNavigation();
        else if (event.key === "Escape" && searchOpen) {
          setSearch("");
          setSearchOpen(false);
        }
      }}
    >
      {mobile && (
        <button
          className="mobile-scrim"
          aria-hidden="true"
          tabIndex={-1}
          onClick={closeNavigation}
        />
      )}
      <aside
        id="workspace-sidebar"
        className={"sidebar glass " + (mobile ? "open" : "")}
        aria-label="Main navigation"
      >
        <div className="sidebar-head">
          <Brand />
          <button
            className="icon-button collapse-button"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={collapse}
          >
            <PanelLeftClose size={18} />
          </button>
          {mobile && (
            <button
              className="icon-button drawer-close"
              aria-label="Close navigation"
              onClick={closeNavigation}
              autoFocus
            >
              <X size={20} />
            </button>
          )}
        </div>
        <div className="sidebar-section-label">
          {effectiveIsAdmin ? "Admin Console" : readable(effectiveRole)}
        </div>
        <nav aria-label="Workspace modules">
          {sidebarItems.map(({ title, icon: Icon, route }) => (
            <NavLink
              to={route}
              end
              key={route}
              className="module-nav-link"
              title={title}
              aria-label={title}
              onClick={() => setMobile(false)}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{title}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-account">
          {isAdmin && (
            <label className="sidebar-role-switcher">
              <span>Switch workspace</span>
              <select
                aria-label="Switch role view"
                value={viewAsRole ?? ""}
                onChange={(event) => {
                  const next = event.target.value || null;
                  setViewAsRole(next);
                  setMobile(false);
                  navigate("/");
                }}
              >
                {SWITCHABLE_ROLES.map((opt) => (
                  <option key={opt.value || "admin"} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div
            className="sidebar-profile"
            aria-label="User profile"
            title={`${user.name} · ${readable(user.role)} (${user.email})`}
          >
            <span className="sidebar-avatar" aria-hidden="true">
              {user.name.slice(0, 2).toUpperCase()}
              <i className="sidebar-avatar-dot" />
            </span>
            <div className="sidebar-profile-meta">
              <strong>{user.name}</strong>
              <small>
                {readable(user.role)} · {user.email}
              </small>
            </div>
          </div>
          {logout.isError && <ErrorMessage error={logout.error} />}
          <button
            type="button"
            className="sidebar-signout"
            aria-label="Sign out"
            title="Sign out"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            <LogOut size={18} aria-hidden="true" />
            <span>{logout.isPending ? "Signing out…" : "Sign out"}</span>
          </button>
        </div>
      </aside>
      <div className="workspace">
        <div className="workspace-toolbar">
          <header className="topbar glass">
            <div
              className={"topbar-left " + (searchOpen ? "is-search-open" : "")}
            >
              <button
                ref={menuButton}
                className="icon-button mobile-menu"
                aria-label="Open navigation"
                aria-expanded={mobile}
                aria-controls="workspace-sidebar"
                onClick={() => {
                  setPanel("");
                  setMobile(true);
                }}
              >
                <Menu size={21} />
              </button>
              <span className="topbar-title" aria-label="Current page">
                {current?.title ?? "Overview"}
              </span>
            </div>
            <div className="top-actions">
              <div
                ref={searchWrapRef}
                className={"topbar-search " + (searchOpen ? "is-open" : "")}
              >
                <button
                  type="button"
                  className="topbar-search-trigger"
                  aria-label={searchOpen ? "Search" : "Open search"}
                  aria-expanded={searchOpen}
                  onClick={() => {
                    if (!searchOpen) {
                      setPanel("");
                      setSearchOpen(true);
                    } else {
                      searchInputRef.current?.focus();
                    }
                  }}
                >
                  <Search size={19} aria-hidden="true" />
                </button>
                <input
                  ref={searchInputRef}
                  aria-label="Search pages"
                  placeholder="Search pages…"
                  value={search}
                  tabIndex={searchOpen ? 0 : -1}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setSearch("");
                      setSearchOpen(false);
                    }
                    if (event.key === "Enter" && matches[0]) {
                      navigate(matches[0].route);
                      setSearch("");
                      setSearchOpen(false);
                    }
                  }}
                />
                {searchOpen && (
                  <button
                    type="button"
                    className="topbar-search-close"
                    aria-label="Close search"
                    onClick={() => {
                      setSearch("");
                      setSearchOpen(false);
                    }}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                )}
                {searchOpen && (
                  <div className="popover glass search-results">
                    {matches.length ? (
                      matches.slice(0, 8).map((page) => (
                        <Link
                          to={page.route}
                          key={page.route + page.label}
                          onClick={() => {
                            setSearch("");
                            setSearchOpen(false);
                          }}
                        >
                          {page.label}
                        </Link>
                      ))
                    ) : (
                      <p>No pages match.</p>
                    )}
                  </div>
                )}
              </div>
              <ThemeToggle variant="pill" />
              <button
                className="icon-button"
                title="Notifications"
                aria-label="Notifications"
                aria-expanded={panel === "notifications"}
                onClick={() => {
                  setSearchOpen(false);
                  togglePanel("notifications");
                }}
              >
                <Bell size={20} />
              </button>
            </div>
            {panel === "notifications" && (
              <section className="popover glass">
                <h2>Notifications</h2>
                {alerts.isPending ? (
                  <Loading />
                ) : alerts.isError ? (
                  <ErrorMessage error={alerts.error} />
                ) : alerts.data.length ? (
                  alerts.data.map((row) => (
                    <Link
                      key={row.id}
                      to="/decision-support#alerts"
                      onClick={() => setPanel("")}
                    >
                      {String(row.title)}
                    </Link>
                  ))
                ) : (
                  <p>No alerts in your workspace.</p>
                )}
              </section>
            )}
          </header>
        </div>
        <main className="content">
          {user.demo && (
            <p className="demo-notice" role="status">
              Demo workspace · Read-only sample data
            </p>
          )}
          {isAdmin && viewAsRole && (
            <div className="role-preview-banner glass" role="status">
              <span>
                Viewing as <strong>{readable(viewAsRole)}</strong> (signed in as{" "}
                {user.email})
              </span>
              <button
                type="button"
                className="button secondary btn-sm"
                onClick={() => {
                  setViewAsRole(null);
                  navigate("/");
                }}
              >
                Back to Administrator
              </button>
            </div>
          )}
          <motion.div
            key={`${effectiveRole}:${location.pathname}`}
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <Routes>
              <Route
                path="/ai-studio"
                element={<AiYieldStudioPage user={user} />}
              />
              <Route
                path="/ops/field"
                element={<FieldWorkerWorkspace user={user} />}
              />
              <Route
                path="/ops/harvest"
                element={<HarvestTeamWorkspace user={user} />}
              />
              <Route
                path="/ops/agronomy"
                element={<AgronomistWorkspace user={user} />}
              />
              <Route path="/overview" element={<Dashboard />} />
              {!user.demo && effectiveRole === "field_worker" && (
                <Route
                  path="/"
                  element={<FieldWorkerWorkspace user={user} />}
                />
              )}
              {!user.demo && effectiveRole === "harvest_team" && (
                <Route
                  path="/"
                  element={<HarvestTeamWorkspace user={user} />}
                />
              )}
              {!user.demo && effectiveRole === "agronomist" && (
                <Route path="/" element={<AgronomistWorkspace user={user} />} />
              )}
              {!user.demo && effectiveRole === "data_analyst" && (
                <Route path="/" element={<AiYieldStudioPage user={user} />} />
              )}
              {isAdmin && (
                <>
                  {effectiveIsAdmin && (
                    <Route path="/" element={<AdminDashboardPage />} />
                  )}
                  <Route
                    path="/admin/users"
                    element={<AdminUsersPage currentUser={user} />}
                  />
                  <Route path="/admin/roles" element={<AdminRolesPage />} />
                  <Route
                    path="/admin/import-export"
                    element={<AdminImportExportPage user={user} />}
                  />
                  <Route
                    path="/admin/validation"
                    element={<AdminValidationPage />}
                  />
                  <Route path="/admin/qaqc" element={<AdminQaqcPage />} />
                  <Route path="/admin/audit" element={<AdminAuditPage />} />
                  <Route
                    path="/admin/settings"
                    element={<AdminSettingsPage />}
                  />
                  <Route path="/admin/backups" element={<AdminBackupsPage />} />
                  <Route
                    path="/users"
                    element={<Navigate to="/admin/users" replace />}
                  />
                  <Route
                    path="/roles"
                    element={<Navigate to="/admin/roles" replace />}
                  />
                  <Route
                    path="/farm-access"
                    element={<Navigate to="/admin/users" replace />}
                  />
                  <Route
                    path="/audit"
                    element={<Navigate to="/admin/audit" replace />}
                  />
                  <Route
                    path="/settings"
                    element={<Navigate to="/admin/settings" replace />}
                  />
                </>
              )}
              {permittedModules
                .filter(
                  (group) =>
                    group.route !== "/" ||
                    user.demo ||
                    effectiveRole === "farm_manager" ||
                    effectiveRole === "viewer",
                )
                .map((group) => (
                  <Route
                    path={group.route}
                    key={group.route}
                    element={<ModulePage module={group} user={user} />}
                  />
                ))}
              {permittedModules.flatMap((group) =>
                group.pages.flatMap((page) =>
                  [page.route, ...(page.aliases ?? [])]
                    .filter((route) => route !== group.route)
                    .filter(
                      (route) =>
                        !isAdmin ||
                        ![
                          "/users",
                          "/roles",
                          "/farm-access",
                          "/audit",
                          "/settings",
                        ].includes(route),
                    )
                    .map((route) => (
                      <Route
                        path={route}
                        key={route}
                        element={
                          <Navigate to={sectionUrl(group, page)} replace />
                        }
                      />
                    )),
                ),
              )}
              <Route
                path="*"
                element={
                  <Empty title="Page unavailable">
                    <Link to="/">Return to dashboard</Link>
                  </Empty>
                }
              />
            </Routes>
          </motion.div>
        </main>
      </div>
    </div>
  );
}

function App() {
  const theme = useWorkspace((state) => state.theme);
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<User>("/auth/me"),
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  if (me.isPending)
    return (
      <main className="initial-state">
        <Loading />
      </main>
    );
  if (me.isError)
    return me.error instanceof ApiError && me.error.status === 401 ? (
      <SignIn />
    ) : (
      <main className="initial-state">
        <Brand />
        <ErrorMessage error={me.error} />
        <button className="button" onClick={() => void me.refetch()}>
          Retry connection
        </button>
      </main>
    );
  return me.data ? <Shell user={me.data} /> : <SignIn />;
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
