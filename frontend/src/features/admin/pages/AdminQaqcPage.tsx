import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, X } from "lucide-react";
import { api } from "../../../services/api";
import { ErrorMessage, Loading } from "../../../components/glass/Feedback";
import { AdminPageHeader, AdminToggle } from "../AdminPrimitives";

type QaqcConfig = {
  policies: {
    key: string;
    name: string;
    description: string;
    enabled: boolean;
  }[];
  sample_pct: number;
  rejection_threshold_pct: number;
  rejection_reasons: string[];
  stage_guidelines: {
    stage: string;
    parameter: string;
    green: string;
    yellow: string;
    red: string;
  }[];
};

export function AdminQaqcPage() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-qaqc-config"],
    queryFn: () => api<QaqcConfig>("/admin/qaqc-config"),
  });

  const [draft, setDraft] = useState<QaqcConfig | null>(null);
  const [newReason, setNewReason] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (query.data) {
      setDraft(structuredClone(query.data));
    }
  }, [query.data]);

  const dirty =
    draft !== null &&
    query.data !== undefined &&
    JSON.stringify(draft) !== JSON.stringify(query.data);

  const saveMutation = useMutation({
    mutationFn: () =>
      api<QaqcConfig>("/admin/qaqc-config", {
        method: "PUT",
        body: JSON.stringify(draft),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin-qaqc-config"] });
      setToast("QA/QC configuration saved.");
    },
  });

  function addReason() {
    const val = newReason.trim();
    if (!val || !draft) return;
    if (!draft.rejection_reasons.includes(val)) {
      setDraft({
        ...draft,
        rejection_reasons: [...draft.rejection_reasons, val],
      });
    }
    setNewReason("");
  }

  function addGuideline() {
    if (!draft) return;
    setDraft({
      ...draft,
      stage_guidelines: [
        ...draft.stage_guidelines,
        { stage: "", parameter: "", green: "", yellow: "", red: "" },
      ],
    });
  }

  return (
    <div className="adm-page">
      <AdminPageHeader
        eyebrow="QUALITY POLICY"
        title="QA/QC Configuration"
        description="Define inspection workflows, sampling thresholds, rejection reasons, and GREEN / YELLOW / RED guidelines."
        actions={
          <>
            <button
              type="button"
              className="button secondary"
              disabled={!dirty || saveMutation.isPending}
              onClick={() =>
                query.data && setDraft(structuredClone(query.data))
              }
            >
              Reset
            </button>
            <button
              type="button"
              className="button"
              disabled={!dirty || saveMutation.isPending || !draft}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending ? "Saving…" : "Save configuration"}
            </button>
          </>
        }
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
        <>
          <div className="adm-grid-2">
            <section className="glass panel">
              <div className="panel-heading">
                <div>
                  <h2>Inspection policies</h2>
                  <p>Toggle required QA/QC gates across farm workflows.</p>
                </div>
              </div>
              <div className="adm-perm-list">
                {draft.policies.map((policy, idx) => (
                  <div className="adm-perm-row" key={policy.key}>
                    <div>
                      <strong>{policy.name}</strong>
                      <small>{policy.description}</small>
                    </div>
                    <AdminToggle
                      checked={policy.enabled}
                      label={policy.name}
                      onChange={(enabled) => {
                        const next = [...draft.policies];
                        next[idx] = { ...policy, enabled };
                        setDraft({ ...draft, policies: next });
                      }}
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="glass panel">
              <div className="panel-heading">
                <div>
                  <h2>Sampling &amp; rejection rules</h2>
                  <p>Thresholds applied during harvest quality inspections.</p>
                </div>
              </div>
              <div className="fm-form">
                <div className="form-grid admin-user-grid">
                  <label>
                    <span>Sample grading percentage (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={draft.sample_pct}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          sample_pct: Number(e.target.value),
                        })
                      }
                    />
                  </label>
                  <label>
                    <span>Escalation rejection threshold (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={draft.rejection_threshold_pct}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          rejection_threshold_pct: Number(e.target.value),
                        })
                      }
                    />
                  </label>
                </div>
                <div className="adm-divider" />
                <label htmlFor="adm-new-reason">Rejection reasons</label>
                <div className="adm-reason-chips">
                  {draft.rejection_reasons.map((reason) => (
                    <span className="adm-reason-chip" key={reason}>
                      {reason}
                      <button
                        type="button"
                        aria-label={`Remove ${reason}`}
                        onClick={() =>
                          setDraft({
                            ...draft,
                            rejection_reasons: draft.rejection_reasons.filter(
                              (r) => r !== reason,
                            ),
                          })
                        }
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="adm-assign-inline">
                  <input
                    id="adm-new-reason"
                    type="text"
                    placeholder="Add rejection reason…"
                    value={newReason}
                    onChange={(e) => setNewReason(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addReason();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="button secondary"
                    onClick={addReason}
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
              </div>
            </section>
          </div>

          <section className="glass panel">
            <div className="panel-heading">
              <div>
                <h2>GREEN / YELLOW / RED stage guidelines</h2>
                <p>
                  Define agronomic thresholds per growth stage (ready to
                  populate from your QA/QC guideline workbook).
                </p>
              </div>
              <button
                type="button"
                className="button secondary"
                onClick={addGuideline}
              >
                <Plus size={14} /> Add guideline
              </button>
            </div>
            {draft.stage_guidelines.length === 0 ? (
              <p className="field-hint">
                No guidelines configured yet. Click Add guideline to define
                stage thresholds.
              </p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>DAT / Stage</th>
                      <th>Parameter</th>
                      <th>GREEN</th>
                      <th>YELLOW</th>
                      <th>RED</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {draft.stage_guidelines.map((row, idx) => (
                      <tr key={idx}>
                        {(
                          [
                            "stage",
                            "parameter",
                            "green",
                            "yellow",
                            "red",
                          ] as const
                        ).map((field) => (
                          <td key={field}>
                            <input
                              type="text"
                              value={row[field]}
                              onChange={(e) => {
                                const next = [...draft.stage_guidelines];
                                next[idx] = { ...row, [field]: e.target.value };
                                setDraft({ ...draft, stage_guidelines: next });
                              }}
                            />
                          </td>
                        ))}
                        <td>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label="Remove guideline"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                stage_guidelines: draft.stage_guidelines.filter(
                                  (_g, i) => i !== idx,
                                ),
                              })
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
