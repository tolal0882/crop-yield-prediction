import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Boxes,
  CalendarDays,
  ChartNoAxesCombined,
  FlaskConical,
  MapPin,
  Sprout,
  Wheat,
} from "lucide-react";
import { Link } from "react-router-dom";
import { api, queryString } from "../services/api";
import { useWorkspace } from "../stores/workspace";
import { Empty, ErrorMessage, Loading } from "../components/glass/Feedback";

const Chart = lazy(() => import("./HarvestChart"));
type DashboardData = {
  farms: number;
  blocks: number;
  batches: number;
  verified_harvests: number;
  daily: { date: string; kg: number }[];
  study: null | {
    qa_block_identities: number;
    qa_zones: number;
    tier_1_derived: number;
    stage_7_derived: number;
    harvest_workbook_available: boolean;
  };
};

export function Dashboard({ title = "Farm overview" }: { title?: string }) {
  const filters = useWorkspace((state) => state.filters);
  const query = useQuery({
    queryKey: ["dashboard", filters],
    queryFn: () => api<DashboardData>("/dashboard" + queryString(filters)),
  });
  if (query.isPending) return <Loading />;
  if (query.isError) return <ErrorMessage error={query.error} />;
  const { farms, blocks, batches, verified_harvests, daily, study } =
    query.data;
  const stats = [
    {
      label: "Farms",
      value: farms,
      icon: MapPin,
      detail: "Authorized farm records",
    },
    {
      label: "Farm blocks",
      value: blocks,
      icon: Boxes,
      detail: "Recorded production units",
    },
    {
      label: "Planting batches",
      value: batches,
      icon: CalendarDays,
      detail: "Planting records in scope",
    },
    {
      label: "Verified harvests",
      value: verified_harvests,
      icon: Wheat,
      detail: "Reviewed harvest records",
    },
  ];
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{title}</h1>
          <p>Monitor production, field observations, and harvest activity.</p>
        </div>
        <Link className="button secondary" to="/farm-management#farms">
          Manage farms <ArrowUpRight size={16} />
        </Link>
      </div>
      <section className="hero">
        <div className="hero-content">
          <div className="hero-kicker">
            <Sprout size={17} /> PURSAT, CAMBODIA
          </div>
          <h2>
            Chili production
            <br />
            case study
          </h2>
          <p>Red Sky 86 F1 Hot Chilli</p>
          <Link to="/crops" className="button hero-link">
            Explore crop profiles <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="field-lines" aria-hidden="true" />
      </section>
      <section className="stat-grid" aria-label="Farm statistics">
        {stats.map(({ label, value, icon: Icon, detail }) => (
          <article className="glass stat" key={label}>
            <span className="icon-tile">
              <Icon size={18} />
            </span>
            <span>{label}</span>
            <strong>{value.toLocaleString()}</strong>
            <small>{detail}</small>
          </article>
        ))}
      </section>
      <section className="dashboard-lower">
        <article className="glass panel">
          <div className="panel-heading">
            <div>
              <h2>Harvest activity</h2>
              <p>Verified harvest weight by date</p>
            </div>
            <ChartNoAxesCombined size={20} />
          </div>
          {daily.length ? (
            <Suspense fallback={<Loading />}>
              <Chart records={daily} />
            </Suspense>
          ) : (
            <Empty title="No verified harvests in scope">
              Reviewed field records will appear here.
            </Empty>
          )}
        </article>
        {study && (
          <article className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>Case-study data</h2>
                <p>QA/QC workbook and reference CSVs</p>
              </div>
              <FlaskConical size={20} />
            </div>
            <dl className="study-stats">
              <div>
                <dt>QA/QC block identities</dt>
                <dd>{study.qa_block_identities}</dd>
              </div>
              <div>
                <dt>QA/QC zones</dt>
                <dd>{study.qa_zones}</dd>
              </div>
              <div>
                <dt>Tier 1 · derived</dt>
                <dd>{study.tier_1_derived}</dd>
              </div>
              <div>
                <dt>Stage 7 · derived</dt>
                <dd>{study.stage_7_derived}</dd>
              </div>
            </dl>
            <div className="status amber">
              {study.harvest_workbook_available
                ? "Harvest label review pending"
                : "Awaiting original harvest workbook"}
            </div>
          </article>
        )}
      </section>
    </>
  );
}
