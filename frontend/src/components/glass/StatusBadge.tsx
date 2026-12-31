const STATUS_TONES: Record<string, string> = {
  active: "tone-green",
  planted: "tone-green",
  growing: "tone-emerald",
  harvesting: "tone-amber",
  completed: "tone-slate",
  planned: "tone-blue",
  fallow: "tone-amber",
  maintenance: "tone-amber",
  inactive: "tone-slate",
  cancelled: "tone-red",
  archived: "tone-muted",
  valid: "tone-green",
  duplicate: "tone-amber",
  error: "tone-red",
};

export function StatusBadge({ status }: { status?: string | null }) {
  const value = (status || "active").toLowerCase();
  const label = value
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
  const tone = STATUS_TONES[value] ?? "tone-slate";
  return <span className={`status-badge ${tone}`}>{label}</span>;
}
