import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";

export const ADMIN_ROLE_META: Record<
  string,
  { label: string; description: string }
> = {
  administrator: {
    label: "Administrator",
    description: "Full system control, users, roles, and platform settings",
  },
  farm_manager: {
    label: "Farm Manager",
    description: "Manage assigned farms, zones, blocks, cycles, and harvests",
  },
  agronomist: {
    label: "Agronomist",
    description: "Record observations, QA/QC, and verify agricultural data",
  },
  field_worker: {
    label: "Field Worker",
    description: "Enter field observations, plant health, and monitoring logs",
  },
  harvest_team: {
    label: "Harvest Team",
    description: "Record harvests, fruit grading, and batch collections",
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

export const ADMIN_PERMISSION_META: Record<
  string,
  { label: string; description: string }
> = {
  read: {
    label: "Read",
    description: "View dashboards, farms, and authorized operational records",
  },
  farm: {
    label: "Farms & Harvests",
    description: "Create and edit zones, blocks, cycles, batches, and harvests",
  },
  observe: {
    label: "Field Monitoring",
    description: "Record observations, QA/QC checks, weather, and soil entries",
  },
  review: {
    label: "Agronomic Review",
    description: "Verify harvests, approve datasets, and manage alerts",
  },
  analyze: {
    label: "Analytics & Data",
    description: "Import datasets, run training jobs, and export evaluations",
  },
  predict: {
    label: "Predictions",
    description: "Generate pre-season and in-season yield predictions",
  },
  admin: {
    label: "Administration",
    description: "Manage users, roles, farm access, backups, and settings",
  },
};

export function adminRoleLabel(name?: string | null) {
  if (!name) return "Unknown";
  return (
    ADMIN_ROLE_META[name]?.label ??
    name.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export function adminRoleDescription(name?: string | null) {
  if (!name) return "";
  return ADMIN_ROLE_META[name]?.description ?? "";
}

export function adminPermissionLabel(name: string) {
  return (
    ADMIN_PERMISSION_META[name]?.label ??
    name.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export function formatShortDate(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function downloadBlob(url: string, filename: string) {
  const response = await fetch("/api/v1" + url, { credentials: "same-origin" });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.detail || "Export failed.");
  }
  const blob = await response.blob();
  const object = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = object;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(object);
}

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="adm-page-header">
      <div>
        <span className="adm-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {actions && <div className="adm-page-actions">{actions}</div>}
    </header>
  );
}

export function AdminKpiCard({
  label,
  value,
  hint,
  tone = "green",
  icon,
  points = [],
}: {
  label: string;
  value: string | number;
  hint: string;
  tone?: "green" | "amber" | "red" | "blue";
  icon?: ReactNode;
  points?: number[];
}) {
  const max = Math.max(...points, 1);
  const polyline = points
    .map(
      (pt, i) =>
        `${(i / Math.max(points.length - 1, 1)) * 100},${26 - (pt / max) * 20}`,
    )
    .join(" ");

  return (
    <article className={`glass adm-kpi adm-tone-${tone}`}>
      <div className="adm-kpi-top">
        <span>{label}</span>
        {icon && <i aria-hidden="true">{icon}</i>}
      </div>
      <strong>{value}</strong>
      <div className="adm-kpi-foot">
        <small>{hint}</small>
        {points.length > 1 && (
          <svg viewBox="0 0 100 30" aria-hidden="true">
            <polyline points={polyline} />
          </svg>
        )}
      </div>
    </article>
  );
}

export function AdminToggle({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`adm-toggle ${checked ? "is-on" : ""}`}
      onClick={() => !disabled && onChange(!checked)}
    >
      <span />
    </button>
  );
}

export function AdminSegmented<T extends string>({
  options,
  value,
  onChange,
  label,
  idPrefix = "adm-seg",
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  idPrefix?: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="adm-segmented glass" role="tablist" aria-label={label}>
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={selected}
            className={selected ? "adm-seg-btn is-active" : "adm-seg-btn"}
            onClick={() => onChange(opt.value)}
          >
            {selected && (
              <motion.span
                layoutId={`${idPrefix}-slider`}
                className="adm-seg-slider"
                aria-hidden="true"
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 380, damping: 32 }
                }
              />
            )}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function AdminDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="adm-drawer-backdrop"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.aside
            className="glass adm-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={reduceMotion ? false : { x: 28, opacity: 0, scale: 0.98 }}
            animate={{ x: 0, opacity: 1, scale: 1 }}
            exit={reduceMotion ? undefined : { x: 28, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="adm-drawer-head">
              <div>
                <h2>{title}</h2>
                {subtitle && <p>{subtitle}</p>}
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Close drawer"
                onClick={onClose}
              >
                <X size={18} />
              </button>
            </header>
            <div className="adm-drawer-body">{children}</div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
