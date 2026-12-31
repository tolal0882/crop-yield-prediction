import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { api } from "../../../services/api";
import { useNavCrumbs } from "../../../stores/workspace";
import { ErrorMessage, Loading } from "../../../components/glass/Feedback";
import {
  AdminPageHeader,
  AdminSegmented,
  AdminToggle,
} from "../AdminPrimitives";

type SettingsTab = "general" | "security" | "notifications" | "integrations";

type PlatformSettings = {
  general: {
    platform_name: string;
    default_country: string;
    timezone: string;
    default_area_unit: string;
    default_weight_unit: string;
    maintenance_mode: boolean;
  };
  security: {
    require_strong_passwords: boolean;
    min_password_length: number;
    session_hours: number;
    require_mfa_note: boolean;
    auto_revoke_on_suspend: boolean;
    allow_demo_access: boolean;
  };
  notifications: {
    daily_digest: boolean;
    validation_alerts: boolean;
    import_failure_alerts: boolean;
    audit_change_alerts: boolean;
  };
  integrations: {
    weather_feed_enabled: boolean;
    gis_geojson_import: boolean;
    bulk_excel_import: boolean;
  };
};

export function AdminSettingsPage() {
  const client = useQueryClient();
  const reduceMotion = useReducedMotion();
  const [tab, setTab] = useState<SettingsTab>("general");
  useNavCrumbs([tab[0].toUpperCase() + tab.slice(1)]);
  const [draft, setDraft] = useState<PlatformSettings | null>(null);
  const [toast, setToast] = useState("");

  const query = useQuery({
    queryKey: ["admin-platform-settings"],
    queryFn: () => api<PlatformSettings>("/admin/settings"),
  });

  useEffect(() => {
    if (query.data) setDraft(structuredClone(query.data));
  }, [query.data]);

  const dirty =
    draft !== null &&
    query.data !== undefined &&
    JSON.stringify(draft) !== JSON.stringify(query.data);

  const saveMutation = useMutation({
    mutationFn: () =>
      api<PlatformSettings>("/admin/settings", {
        method: "PUT",
        body: JSON.stringify(draft),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin-platform-settings"] });
      setToast("System settings saved.");
    },
  });

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="PLATFORM CONTROL"
        title="System Settings"
        description="Configure platform defaults, security policies, alerts, and data integrations."
        actions={
          <button
            type="button"
            className="button"
            disabled={!dirty || saveMutation.isPending || !draft}
            onClick={() => saveMutation.mutate()}
          >
            {saveMutation.isPending ? "Saving…" : "Save changes"}
          </button>
        }
      />

      <AdminSegmented
        idPrefix="adm-settings-tab"
        label="Settings category"
        value={tab}
        onChange={setTab}
        options={[
          { value: "general", label: "General" },
          { value: "security", label: "Security" },
          { value: "notifications", label: "Notifications" },
          { value: "integrations", label: "Integrations" },
        ]}
      />

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {saveMutation.isError && <ErrorMessage error={saveMutation.error} />}

      {query.isPending || !draft ? (
        <Loading />
      ) : query.isError ? (
        <ErrorMessage error={query.error} />
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={tab}
            className="glass panel"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            {tab === "general" && (
              <div className="fm-form">
                <div className="form-grid fm-grid-2">
                  <label>
                    <span>Platform name</span>
                    <input
                      type="text"
                      value={draft.general.platform_name}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          general: {
                            ...draft.general,
                            platform_name: e.target.value,
                          },
                        })
                      }
                    />
                  </label>
                  <label>
                    <span>Default country</span>
                    <input
                      type="text"
                      value={draft.general.default_country}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          general: {
                            ...draft.general,
                            default_country: e.target.value,
                          },
                        })
                      }
                    />
                  </label>
                  <label>
                    <span>Timezone</span>
                    <input
                      type="text"
                      value={draft.general.timezone}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          general: {
                            ...draft.general,
                            timezone: e.target.value,
                          },
                        })
                      }
                    />
                  </label>
                  <label>
                    <span>Area unit</span>
                    <select
                      value={draft.general.default_area_unit}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          general: {
                            ...draft.general,
                            default_area_unit: e.target.value,
                          },
                        })
                      }
                    >
                      <option value="ha">Hectares (ha)</option>
                      <option value="m2">Square meters (m²)</option>
                    </select>
                  </label>
                </div>
                <div className="adm-perm-row">
                  <div>
                    <strong>Maintenance mode</strong>
                    <small>
                      Flag the workspace during planned maintenance.
                    </small>
                  </div>
                  <AdminToggle
                    checked={draft.general.maintenance_mode}
                    label="Maintenance mode"
                    onChange={(maintenance_mode) =>
                      setDraft({
                        ...draft,
                        general: { ...draft.general, maintenance_mode },
                      })
                    }
                  />
                </div>
              </div>
            )}

            {tab === "security" && (
              <div className="adm-perm-list">
                <div className="form-grid fm-grid-2">
                  <label>
                    <span>Minimum password length</span>
                    <input
                      type="number"
                      min={8}
                      max={64}
                      value={draft.security.min_password_length}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          security: {
                            ...draft.security,
                            min_password_length: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                  <label>
                    <span>Session duration (hours)</span>
                    <input
                      type="number"
                      min={1}
                      max={168}
                      value={draft.security.session_hours}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          security: {
                            ...draft.security,
                            session_hours: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                </div>
                <div className="adm-perm-row">
                  <div>
                    <strong>Require strong passwords</strong>
                    <small>
                      Enforce minimum length for new staff accounts.
                    </small>
                  </div>
                  <AdminToggle
                    checked={draft.security.require_strong_passwords}
                    label="Require strong passwords"
                    onChange={(require_strong_passwords) =>
                      setDraft({
                        ...draft,
                        security: {
                          ...draft.security,
                          require_strong_passwords,
                        },
                      })
                    }
                  />
                </div>
                <div className="adm-perm-row">
                  <div>
                    <strong>Auto-revoke sessions on suspend</strong>
                    <small>
                      Immediately sign out suspended accounts across all
                      devices.
                    </small>
                  </div>
                  <AdminToggle
                    checked={draft.security.auto_revoke_on_suspend}
                    label="Auto-revoke sessions on suspend"
                    onChange={(auto_revoke_on_suspend) =>
                      setDraft({
                        ...draft,
                        security: { ...draft.security, auto_revoke_on_suspend },
                      })
                    }
                  />
                </div>
              </div>
            )}

            {tab === "notifications" && (
              <div className="adm-perm-list">
                {(
                  [
                    [
                      "daily_digest",
                      "Daily digest",
                      "Summarize daily farm entries and harvests.",
                    ],
                    [
                      "validation_alerts",
                      "Validation alerts",
                      "Notify administrators when data quality issues open.",
                    ],
                    [
                      "import_failure_alerts",
                      "Import failure alerts",
                      "Alert on rejected CSV/Excel bulk import transactions.",
                    ],
                    [
                      "audit_change_alerts",
                      "Audit change alerts",
                      "Flag role, permission, and account status changes.",
                    ],
                  ] as const
                ).map(([key, title, desc]) => (
                  <div className="adm-perm-row" key={key}>
                    <div>
                      <strong>{title}</strong>
                      <small>{desc}</small>
                    </div>
                    <AdminToggle
                      checked={draft.notifications[key]}
                      label={title}
                      onChange={(val) =>
                        setDraft({
                          ...draft,
                          notifications: { ...draft.notifications, [key]: val },
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            )}

            {tab === "integrations" && (
              <div className="adm-perm-list">
                {(
                  [
                    [
                      "weather_feed_enabled",
                      "Automated weather feed",
                      "Enable scheduled ingestion from approved weather stations.",
                    ],
                    [
                      "gis_geojson_import",
                      "GeoJSON boundary import",
                      "Allow polygon uploads for farms, zones, and blocks.",
                    ],
                    [
                      "bulk_excel_import",
                      "Bulk CSV / Excel import",
                      "Allow spreadsheet templates for batch record creation.",
                    ],
                  ] as const
                ).map(([key, title, desc]) => (
                  <div className="adm-perm-row" key={key}>
                    <div>
                      <strong>{title}</strong>
                      <small>{desc}</small>
                    </div>
                    <AdminToggle
                      checked={draft.integrations[key]}
                      label={title}
                      onChange={(val) =>
                        setDraft({
                          ...draft,
                          integrations: { ...draft.integrations, [key]: val },
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          </motion.section>
        </AnimatePresence>
      )}
    </div>
  );
}
