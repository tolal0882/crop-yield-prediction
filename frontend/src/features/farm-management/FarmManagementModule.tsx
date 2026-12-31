import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  CalendarRange,
  Grid3x3,
  Layers,
  MapPin,
  Sprout,
  Upload,
  Warehouse,
} from "lucide-react";
import type { User } from "../../services/api";
import { HeadingLevel } from "../../components/glass/PageTitle";
import { FarmsSection } from "./FarmsSection";
import { ZonesSection } from "./ZonesSection";
import { BlocksSection } from "./BlocksSection";
import { BatchesSection } from "./BatchesSection";
import { CyclesSection } from "./CyclesSection";
import { LocationsSection } from "./LocationsSection";
import { BulkImportModal } from "./BulkImportModal";

const SECTIONS = [
  { id: "farms", label: "Farms", icon: Warehouse },
  { id: "zones", label: "Zones", icon: Layers },
  { id: "blocks", label: "Blocks", icon: Grid3x3 },
  { id: "batches", label: "Planting batches", icon: Sprout },
  { id: "cycles", label: "Production cycles", icon: CalendarRange },
  { id: "locations", label: "Farm locations", icon: MapPin },
] as const;

export function FarmManagementModule({ user }: { user: User }) {
  const location = useLocation();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const tabList = useRef<HTMLDivElement>(null);
  const [importOpen, setImportOpen] = useState(false);

  const canImport =
    user.permissions.includes("admin") || user.permissions.includes("farm");

  const activeIndex = Math.max(
    0,
    SECTIONS.findIndex((sec) => `#${sec.id}` === location.hash),
  );
  const active = SECTIONS[activeIndex];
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
  }, [active.id]);

  function selectTab(index: number) {
    const next = SECTIONS[index];
    if (next.id === active.id) return;
    navigate({
      pathname: "/farm-management",
      search: location.search,
      hash: next.id,
    });
  }

  function handleTabKey(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const last = SECTIONS.length - 1;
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

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>
            {user.role === "administrator"
              ? "Farm Configuration"
              : "Farm management"}
          </h1>
          <p>
            Manage locations, farms, zones, permanent blocks, production cycles,
            and planting batches.
          </p>
        </div>
        {canImport && (
          <button
            type="button"
            className="button secondary"
            onClick={() => setImportOpen(true)}
          >
            <Upload size={16} /> Bulk import CSV / Excel
          </button>
        )}
      </div>

      <div
        className="admin-tabs glass"
        ref={tabList}
        role="tablist"
        aria-label="Farm management sections"
      >
        {SECTIONS.map((sec, index) => {
          const selected = sec.id === active.id;
          const Icon = sec.icon;
          return (
            <button
              key={sec.id}
              type="button"
              id={`fm-tab-${sec.id}`}
              role="tab"
              aria-selected={selected}
              aria-controls={`fm-panel-${sec.id}`}
              className={selected ? "admin-tab is-active" : "admin-tab"}
              tabIndex={selected ? 0 : -1}
              onKeyDown={(event) => handleTabKey(event, index)}
              onClick={() => selectTab(index)}
            >
              {selected && (
                <motion.span
                  layoutId="fm-tab-slider"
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
              <span>{sec.label}</span>
            </button>
          );
        })}
      </div>

      <HeadingLevel.Provider value="h2">
        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={active.id}
            id={`fm-panel-${active.id}`}
            role="tabpanel"
            aria-labelledby={`fm-tab-${active.id}`}
            aria-label={active.label}
            className="admin-tab-panel"
            tabIndex={0}
            initial={reduceMotion ? false : { opacity: 0, x: direction * 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, x: -direction * 18 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {active.id === "farms" && <FarmsSection user={user} />}
            {active.id === "zones" && <ZonesSection user={user} />}
            {active.id === "blocks" && <BlocksSection user={user} />}
            {active.id === "batches" && <BatchesSection user={user} />}
            {active.id === "cycles" && <CyclesSection user={user} />}
            {active.id === "locations" && <LocationsSection user={user} />}
          </motion.section>
        </AnimatePresence>
      </HeadingLevel.Provider>

      {importOpen && (
        <BulkImportModal user={user} onClose={() => setImportOpen(false)} />
      )}
    </>
  );
}
