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
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Bell,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  Search,
  SlidersHorizontal,
  Sun,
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
import {
  Analytics,
  Import,
  Predictions,
  Training,
  WeatherImpact,
} from "../features/Workflows";
import { Choice, readable, Records, useRecords } from "../features/Records";
import { Empty, ErrorMessage, Loading } from "../components/glass/Feedback";
import { HeadingLevel } from "../components/glass/PageTitle";
import { websiteLogo as wordmark } from "../assets/logo";
import "../styles/app.css";

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 3_000 } },
});
const credentials = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="YieldLab Cambodia home">
      <span className="brand-wordmark">
        <img src={wordmark} alt="" width={2169} height={725} />
      </span>
    </Link>
  );
}

function SignIn() {
  const data = useQueryClient();
  const navigate = useNavigate();
  const clearFilters = useWorkspace((state) => state.clear);
  const form = useForm<z.infer<typeof credentials>>({
    resolver: zodResolver(credentials),
  });
  const signIn = useMutation({
    mutationFn: (body: z.infer<typeof credentials>) =>
      post("/auth/login", body),
    onSuccess: () => {
      void data.invalidateQueries({ queryKey: ["me"] });
    },
  });
  const demoAvailability = useQuery({
    queryKey: ["demo-availability"],
    queryFn: () => api<{ enabled: boolean }>("/auth/demo"),
  });
  const demoSignIn = useMutation({
    mutationFn: () => post<void>("/auth/demo"),
    onSuccess: () => {
      clearFilters();
      navigate("/", { replace: true });
      void data.invalidateQueries({ queryKey: ["me"] });
    },
  });
  const signingIn = signIn.isPending || demoSignIn.isPending;
  return (
    <main className="signin">
      <section className="signin-art">
        <Brand />
        <div>
          <p>PURSAT, CAMBODIA</p>
          <h1>Agricultural intelligence for Cambodia</h1>
          <p>Field monitoring, harvest records, and yield forecasting.</p>
        </div>
        <div className="field-lines" aria-hidden="true" />
      </section>
      <section className="signin-content">
        <form
          className="glass panel login"
          onSubmit={form.handleSubmit((body) => {
            if (!signingIn) {
              demoSignIn.reset();
              signIn.mutate(body);
            }
          })}
        >
          <h2>Sign in to YieldLab</h2>
          <label>
            Email
            <input
              type="email"
              autoComplete="username"
              {...form.register("email")}
            />
          </label>
          {form.formState.errors.email && (
            <ErrorMessage
              error={new Error(form.formState.errors.email.message)}
            />
          )}
          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              {...form.register("password")}
            />
          </label>
          {form.formState.errors.password && (
            <ErrorMessage
              error={new Error(form.formState.errors.password.message)}
            />
          )}
          {signIn.isError && <ErrorMessage error={signIn.error} />}
          <button className="button" disabled={signingIn}>
            {signIn.isPending ? "Signing in…" : "Sign in"}
          </button>
          {demoAvailability.data?.enabled && (
            <button
              type="button"
              className="button secondary"
              disabled={signingIn}
              onClick={() => {
                signIn.reset();
                demoSignIn.mutate();
              }}
            >
              {demoSignIn.isPending ? "Opening demo…" : "Try demo account"}
            </button>
          )}
          {demoSignIn.isError && <ErrorMessage error={demoSignIn.error} />}
        </form>
      </section>
    </main>
  );
}

const choices = {
  farm_id: "farms",
  crop_id: "crops",
  variety_id: "varieties",
  zone_id: "zones",
  block_id: "blocks",
  batch_id: "batches",
  stage_id: "stages",
};
const filterNames: Record<string, string> = {
  farm_id: "Farm",
  crop_id: "Crop",
  variety_id: "Variety",
  zone_id: "Zone",
  block_id: "Block",
  batch_id: "Planting batch",
  stage_id: "Growth stage",
  planted_on: "Planting date",
  year: "Production year",
  target: "Prediction target",
  date_start: "Start date",
  date_end: "End date",
};

function FilterPanel({ onClose }: { onClose: () => void }) {
  const { filters, filter, clear } = useWorkspace();
  const locations = useRecords("locations");
  const cycles = useRecords("cycles");
  return (
    <section
      id="workspace-filters"
      className="glass panel filters-panel"
      aria-labelledby="workspace-filters-title"
    >
      <div className="panel-heading">
        <h2 id="workspace-filters-title">Global filters</h2>
        <div className="filter-actions">
          <button className="button secondary" onClick={clear}>
            Clear filters
          </button>
          <button
            className="icon-button"
            aria-label="Close filters"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>
      </div>
      <div className="form-grid">
        {Object.entries(choices).map(([key, resource]) => (
          <label key={key}>
            {filterNames[key]}
            <Choice
              label={filterNames[key]}
              resource={resource}
              value={filters[key] ?? ""}
              change={(value) => filter(key, value)}
            />
          </label>
        ))}
        {["country", "province", "district", "season", "year"].map((key) => {
          const data =
            key === "season" || key === "year" ? cycles.data : locations.data;
          const values = [
            ...new Set(
              (data ?? []).flatMap((row) =>
                row[key] == null ? [] : [String(row[key])],
              ),
            ),
          ].sort();
          return (
            <label key={key}>
              {filterNames[key] || readable(key)}
              <select
                value={filters[key] || ""}
                onChange={(event) => filter(key, event.target.value)}
              >
                <option value="">All</option>
                {values.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          );
        })}
        <label>
          Prediction target
          <select
            value={filters.target || ""}
            onChange={(event) => filter("target", event.target.value)}
          >
            <option value="">All</option>
            {[
              "first_harvest_kg",
              "second_harvest_kg",
              "cumulative_kg",
              "harvest_start_dat",
              "yield_per_plant",
              "yield_per_hectare",
              "marketable_kg",
            ].map((target) => (
              <option key={target} value={target}>
                {readable(target)}
              </option>
            ))}
          </select>
        </label>
        {["planted_on", "date_start", "date_end"].map((key) => (
          <label key={key}>
            {filterNames[key]}
            <input
              type="date"
              value={filters[key] || ""}
              onChange={(event) => filter(key, event.target.value)}
            />
          </label>
        ))}
      </div>
    </section>
  );
}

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

function Shell({ user }: { user: User }) {
  const location = useLocation();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const reduceMotion = useReducedMotion();
  const { theme, collapsed, setTheme, collapse, filters, clear } =
    useWorkspace();
  const [mobile, setMobile] = useState(false);
  const [panel, setPanel] = useState("");
  const [search, setSearch] = useState("");
  const filterButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const filterCount = Object.values(filters).filter(Boolean).length;
  const permittedModules = modules.filter(
    (group) =>
      group.title !== "Administration" || user.permissions.includes("admin"),
  );
  const current = permittedModules.find(
    (group) => group.route === location.pathname,
  );
  const searchTerm = search.trim().toLowerCase();
  const matches = permittedModules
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
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    setMobile(false);
    setPanel("");
    setSearch("");
  }, [location.pathname]);
  useEffect(() => {
    if (!location.hash) {
      window.scrollTo(0, 0);
      return;
    }
    const section = document.getElementById(location.hash.slice(1));
    section?.focus({ preventScroll: true });
    section?.scrollIntoView();
  }, [location.pathname, location.hash]);
  const togglePanel = (name: string) =>
    setPanel((old) => (old === name ? "" : name));
  const closeFilters = () => {
    setPanel("");
    filterButton.current?.focus();
  };
  const closeNavigation = () => {
    setMobile(false);
    menuButton.current?.focus();
  };
  return (
    <div
      className={"shell " + (collapsed ? "collapsed" : "")}
      onKeyDown={(event) => {
        if (event.key === "Escape" && mobile) closeNavigation();
        else if (event.key === "Escape" && panel === "filters") closeFilters();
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
        <nav aria-label="Workspace modules">
          {permittedModules.map(({ title, icon: Icon, route }) => (
            <NavLink
              to={route}
              end
              key={route}
              className="module-nav-link"
              title={title}
              aria-label={title}
              onClick={() => setMobile(false)}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{title}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="dot" />
          <span>Agriculture workspace</span>
        </div>
      </aside>
      <div className="workspace">
        <div className="workspace-toolbar">
          <header className="topbar glass">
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
            <div className="search-wrap">
              <Search size={17} />
              <input
                aria-label="Search pages"
                placeholder="Search"
                value={search}
                onFocus={() => setPanel("search")}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPanel("search");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setPanel("");
                  if (event.key === "Enter" && matches[0]) {
                    navigate(matches[0].route);
                    setPanel("");
                  }
                }}
              />
              {panel === "search" && (
                <div className="popover glass search-results">
                  <button
                    className="icon-button popover-close"
                    aria-label="Close search"
                    onClick={() => setPanel("")}
                  >
                    <X size={16} />
                  </button>
                  {matches.length ? (
                    matches.slice(0, 8).map((page) => (
                      <Link
                        to={page.route}
                        key={page.route + page.label}
                        onClick={() => setPanel("")}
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
            <div className="top-actions">
              <button
                ref={filterButton}
                className="button secondary filter-toggle"
                aria-label="Filters"
                aria-expanded={panel === "filters"}
                aria-controls="workspace-filters"
                onClick={() => togglePanel("filters")}
              >
                <SlidersHorizontal size={17} />
                <span className="filter-label">Filters</span>
                {filterCount > 0 && (
                  <span className="filter-count" aria-hidden="true">
                    {filterCount}
                  </span>
                )}
              </button>
              <button
                className="icon-button theme-button"
                title="Toggle color theme"
                aria-label="Toggle color theme"
                onClick={setTheme}
              >
                {theme === "light" ? <Moon size={19} /> : <Sun size={19} />}
              </button>
              <button
                className="icon-button"
                title="Notifications"
                aria-label="Notifications"
                aria-expanded={panel === "notifications"}
                onClick={() => togglePanel("notifications")}
              >
                <Bell size={19} />
              </button>
              <button
                className="avatar"
                aria-label="User profile"
                aria-expanded={panel === "profile"}
                onClick={() => togglePanel("profile")}
              >
                {user.name.slice(0, 2).toUpperCase()}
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
            {panel === "profile" && (
              <section className="popover glass">
                <h2>{user.name}</h2>
                <p>
                  {user.email} · {readable(user.role)}
                </p>
                <button
                  className="button secondary"
                  onClick={() => logout.mutate()}
                >
                  <LogOut size={16} /> Sign out
                </button>
                {logout.isError && <ErrorMessage error={logout.error} />}
              </section>
            )}
          </header>
          {panel === "filters" && <FilterPanel onClose={closeFilters} />}
        </div>
        <main className="content">
          {user.demo && (
            <p className="demo-notice" role="status">
              Demo workspace · Read-only sample data
            </p>
          )}
          <div className="breadcrumb">
            <Link to="/">Workspace</Link>
            <ChevronRight size={14} />
            <span>{current?.title ?? "Overview"}</span>
          </div>
          <motion.div
            key={location.pathname}
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <Routes>
              {permittedModules.map((group) => (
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
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<User>("/auth/me"),
  });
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
