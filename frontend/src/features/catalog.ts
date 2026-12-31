import {
  Activity,
  BarChart3,
  BellRing,
  BrainCircuit,
  Database,
  FileBarChart,
  LayoutDashboard,
  Map,
  Settings,
  Sprout,
  TrendingUp,
} from "lucide-react";

export type Page = {
  label: string;
  route: string;
  resource?: string;
  description?: string;
  aliases?: string[];
};
const page = (
  label: string,
  route: string,
  resource?: string,
  aliases?: string[],
): Page => ({ label, route, resource, aliases });

export const modules = [
  {
    title: "Overview",
    route: "/",
    icon: LayoutDashboard,
    pages: [page("Dashboard", "/", undefined, ["/production"])],
  },
  {
    title: "Farm management",
    route: "/farm-management",
    icon: Map,
    pages: [
      page("Farms", "/farms", "farms"),
      page("Zones", "/zones", "zones"),
      page("Blocks", "/blocks", "blocks"),
      page("Planting batches", "/batches", "batches"),
      page("Production cycles", "/cycles", "cycles"),
      page("Farm locations", "/locations", "locations"),
    ],
  },
  {
    title: "Crop management",
    route: "/crop-management",
    icon: Sprout,
    pages: [
      page("Crop profiles and configurations", "/crops", "crops", [
        "/crop-config",
      ]),
      page("Crop varieties", "/varieties", "varieties"),
      page("Growth stages", "/stages", "stages"),
    ],
  },
  {
    title: "Field monitoring",
    route: "/field-monitoring",
    icon: Activity,
    pages: [
      page("Observations and plant health", "/observations", "observations", [
        "/health",
      ]),
      page("QA/QC management", "/quality", "quality-records"),
      page("Weather monitoring", "/weather", "weather"),
      page("Soil conditions", "/soil", "soil"),
    ],
  },
  {
    title: "AI predictions",
    route: "/predictions",
    icon: BrainCircuit,
    pages: [
      page("Pre-season yield", "/predict/pre-season"),
      page("In-season yield", "/predict/in-season"),
      page("Harvest timing", "/predict/timing"),
      page("Harvest quantity", "/predict/quantity"),
    ],
  },
  {
    title: "Model management",
    route: "/model-management",
    icon: TrendingUp,
    pages: [
      page("Model training", "/training"),
      page("Model comparison", "/comparison", "experiments"),
      page("Training progress", "/training/progress", "jobs"),
      page("Model registry and history", "/models", "models", [
        "/model-history",
      ]),
      page("Prediction uncertainty", "/uncertainty", "experiments"),
    ],
  },
  {
    title: "Agricultural analytics",
    route: "/agricultural-analytics",
    icon: BarChart3,
    pages: [
      page("Historical production and yield trends", "/historical", undefined, [
        "/trends",
      ]),
      page("Zone comparison", "/zone-comparison"),
      page("Block comparison", "/block-comparison"),
      page("Crop performance", "/crop-performance"),
      page("Weather impact", "/weather-impact", "weather"),
    ],
  },
  {
    title: "Decision support",
    route: "/decision-support",
    icon: BellRing,
    pages: [
      page("Recommendations", "/recommendations", "recommendations"),
      page("Risk alerts", "/alerts", "alerts"),
      page("Harvest planning", "/harvest-planning", "harvests"),
    ],
  },
  {
    title: "Data management",
    route: "/data-management",
    icon: Database,
    pages: [
      page("Dataset import", "/import"),
      page("Dataset validation", "/validation", "imports"),
      page("Data quality and missing data", "/data-quality", "quality-issues", [
        "/missing-data",
      ]),
      page("Dataset versions and export", "/datasets", "datasets", ["/export"]),
    ],
  },
  {
    title: "Reports",
    route: "/reports",
    icon: FileBarChart,
    pages: [
      page("Production reports", "/reports/production", "reports"),
      page("Harvest reports", "/reports/harvest", "reports"),
      page("Prediction reports", "/reports/prediction", "reports"),
      page("Model evaluation reports", "/reports/model", "reports"),
    ],
  },
  {
    title: "Administration",
    route: "/administration",
    icon: Settings,
    pages: [
      page("User management", "/users", "users"),
      page("Roles and permissions", "/roles", "role-permissions"),
      page("Farm access", "/farm-access", "farm-access"),
      page("Audit history", "/audit", "audit"),
      page("System settings", "/settings", "settings"),
    ],
  },
];

export type WorkspaceModule = (typeof modules)[number];

export const sectionId = (page: Page) =>
  page.route.slice(1).replaceAll("/", "-");

export const sectionUrl = (module: WorkspaceModule, page: Page) =>
  module.route === "/" ? "/" : module.route + "#" + sectionId(page);
