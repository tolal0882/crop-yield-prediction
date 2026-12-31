import { useState } from "react";
import { Upload } from "lucide-react";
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
  { id: "farms", label: "Farms" },
  { id: "zones", label: "Zones" },
  { id: "blocks", label: "Blocks" },
  { id: "batches", label: "Planting batches" },
  { id: "cycles", label: "Production cycles" },
  { id: "locations", label: "Farm locations" },
];

export function FarmManagementModule({ user }: { user: User }) {
  const [importOpen, setImportOpen] = useState(false);
  const canImport =
    user.permissions.includes("admin") || user.permissions.includes("farm");

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Farm management</h1>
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

      <nav className="module-links" aria-label="On this page">
        {SECTIONS.map((sec) => (
          <a key={sec.id} href={`#${sec.id}`} className="button secondary">
            {sec.label}
          </a>
        ))}
      </nav>

      <HeadingLevel.Provider value="h2">
        <section
          id="farms"
          aria-label="Farms"
          tabIndex={-1}
          className="module-section"
        >
          <FarmsSection user={user} />
        </section>
        <section
          id="zones"
          aria-label="Zones"
          tabIndex={-1}
          className="module-section"
        >
          <ZonesSection user={user} />
        </section>
        <section
          id="blocks"
          aria-label="Blocks"
          tabIndex={-1}
          className="module-section"
        >
          <BlocksSection user={user} />
        </section>
        <section
          id="batches"
          aria-label="Planting batches"
          tabIndex={-1}
          className="module-section"
        >
          <BatchesSection user={user} />
        </section>
        <section
          id="cycles"
          aria-label="Production cycles"
          tabIndex={-1}
          className="module-section"
        >
          <CyclesSection user={user} />
        </section>
        <section
          id="locations"
          aria-label="Farm locations"
          tabIndex={-1}
          className="module-section"
        >
          <LocationsSection user={user} />
        </section>
      </HeadingLevel.Provider>

      {importOpen && (
        <BulkImportModal user={user} onClose={() => setImportOpen(false)} />
      )}
    </>
  );
}
