import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Sparkles,
  User as UserIcon,
  UserPlus,
} from "lucide-react";
import { api, post } from "../services/api";
import { useWorkspace } from "../stores/workspace";
import { Brand } from "../components/Brand";
import { ThemeToggle } from "../components/ThemeToggle";
import { ErrorMessage } from "../components/glass/Feedback";
import { LoginScene3D } from "./LoginScene3D";

const credentials = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

const registrationSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name."),
    email: z.string().trim().email("Enter a valid email address."),
    requested_role: z.enum([
      "field_worker",
      "harvest_team",
      "agronomist",
      "farm_manager",
      "data_analyst",
      "viewer",
    ]),
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirmPassword: z.string().min(1, "Confirm your password."),
    note: z.string().max(500).optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

const REQUESTABLE_POSITIONS = [
  { value: "field_worker", label: "Field Worker" },
  { value: "harvest_team", label: "Harvest Team" },
  { value: "agronomist", label: "Agronomist" },
  { value: "farm_manager", label: "Farm Manager" },
  { value: "data_analyst", label: "Data Analyst" },
  { value: "viewer", label: "Viewer (Read-only)" },
] as const;

export function SignIn() {
  const data = useQueryClient();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const clearFilters = useWorkspace((state) => state.clear);
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [showPassword, setShowPassword] = useState(false);
  const [registeredMsg, setRegisteredMsg] = useState("");

  const form = useForm<z.infer<typeof credentials>>({
    resolver: zodResolver(credentials),
  });

  const regForm = useForm<z.infer<typeof registrationSchema>>({
    resolver: zodResolver(registrationSchema),
    defaultValues: { requested_role: "field_worker" },
  });

  const signIn = useMutation({
    mutationFn: (body: z.infer<typeof credentials>) =>
      post("/auth/login", body),
    onSuccess: () => {
      void data.invalidateQueries({ queryKey: ["me"] });
    },
  });

  const registerMutation = useMutation({
    mutationFn: (body: z.infer<typeof registrationSchema>) =>
      post<{ status: string; message: string }>("/auth/register", {
        name: body.name,
        email: body.email,
        password: body.password,
        requested_role: body.requested_role,
        note: body.note?.trim() || undefined,
      }),
    onSuccess: (res) => {
      setRegisteredMsg(res.message);
      regForm.reset({ requested_role: "field_worker" });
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

  const signingIn =
    signIn.isPending || demoSignIn.isPending || registerMutation.isPending;

  function handleCardMove(event: React.PointerEvent<HTMLElement>) {
    if (reduceMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const mx = ((event.clientX - rect.left) / rect.width) * 100;
    const my = ((event.clientY - rect.top) / rect.height) * 100;
    event.currentTarget.style.setProperty("--mx", `${mx}%`);
    event.currentTarget.style.setProperty("--my", `${my}%`);
  }

  function switchMode(next: "signin" | "register") {
    setMode(next);
    setRegisteredMsg("");
    signIn.reset();
    registerMutation.reset();
  }

  return (
    <main className="signin-stage">
      <div className="signin-ambient" aria-hidden="true">
        <span className="ambient-blob blob-one" />
        <span className="ambient-blob blob-two" />
        <span className="ambient-blob blob-three" />
        <div className="signin-grain" />
      </div>

      <div className="signin-layout">
        <motion.section
          className="signin-showcase"
          initial={reduceMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        >
          <p className="signin-eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            CAMBODIA · MULTI-CROP AI PLATFORM
          </p>
          <h1>Agricultural intelligence, grounded in the field.</h1>
          <p className="signin-lead">
            Multi-crop farm management, weather &amp; soil signals, verified
            harvests, and cutoff-aware AI yield forecasts across Cambodia.
          </p>
          <LoginScene3D />
        </motion.section>

        <motion.section
          className="signin-card-wrap"
          initial={reduceMotion ? false : { opacity: 0, y: 22, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{
            duration: 0.7,
            delay: 0.08,
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          <div
            className="liquid-card login-form"
            onPointerMove={handleCardMove}
          >
            <div className="login-sheen" aria-hidden="true" />
            <div className="login-card-bar">
              <Brand className="login-card-brand" />
              <ThemeToggle variant="pill" />
            </div>

            <div
              className="login-mode-tabs"
              role="tablist"
              aria-label="Account access mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signin"}
                className={mode === "signin" ? "is-active" : ""}
                onClick={() => switchMode("signin")}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                className={mode === "register" ? "is-active" : ""}
                onClick={() => switchMode("register")}
              >
                <UserPlus size={14} aria-hidden="true" />
                Request account
              </button>
            </div>

            {mode === "signin" ? (
              <form
                className="login-fields"
                onSubmit={form.handleSubmit((body) => {
                  if (!signingIn) {
                    demoSignIn.reset();
                    signIn.mutate(body);
                  }
                })}
              >
                <div className="login-header">
                  <h2>Sign in to YieldLab</h2>
                  <p>
                    Access your farm records, trials, and harvest analytics.
                  </p>
                </div>

                <div className="field-group">
                  <label htmlFor="signin-email">Email</label>
                  <div className="input-shell">
                    <Mail size={16} className="input-icon" aria-hidden="true" />
                    <input
                      id="signin-email"
                      type="email"
                      autoComplete="username"
                      placeholder="you@example.com"
                      {...form.register("email")}
                    />
                  </div>
                  {form.formState.errors.email && (
                    <ErrorMessage
                      error={new Error(form.formState.errors.email.message)}
                    />
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="signin-password">Password</label>
                  <div className="input-shell">
                    <Lock size={16} className="input-icon" aria-hidden="true" />
                    <input
                      id="signin-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      {...form.register("password")}
                    />
                    <button
                      type="button"
                      className="input-action"
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((value) => !value)}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {form.formState.errors.password && (
                    <ErrorMessage
                      error={new Error(form.formState.errors.password.message)}
                    />
                  )}
                </div>

                {signIn.isError && <ErrorMessage error={signIn.error} />}

                <motion.button
                  type="submit"
                  className="button login-primary"
                  disabled={signingIn}
                  whileTap={reduceMotion ? undefined : { scale: 0.985 }}
                >
                  <span>{signIn.isPending ? "Signing in…" : "Sign in"}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </motion.button>

                {demoAvailability.data?.enabled && (
                  <>
                    <div className="login-divider" aria-hidden="true">
                      <span>or explore</span>
                    </div>
                    <motion.button
                      type="button"
                      className="button secondary login-demo"
                      disabled={signingIn}
                      whileTap={reduceMotion ? undefined : { scale: 0.985 }}
                      onClick={() => {
                        signIn.reset();
                        demoSignIn.mutate();
                      }}
                    >
                      <Sparkles size={15} aria-hidden="true" />
                      <span>
                        {demoSignIn.isPending
                          ? "Opening demo…"
                          : "Try demo account"}
                      </span>
                    </motion.button>
                    <p className="login-helper">
                      1-hour read-only workspace · synthetic sample records
                    </p>
                  </>
                )}

                {demoSignIn.isError && (
                  <ErrorMessage error={demoSignIn.error} />
                )}
              </form>
            ) : registeredMsg ? (
              <div className="login-pending-box" role="status">
                <CheckCircle2 size={28} aria-hidden="true" />
                <h2>Request submitted</h2>
                <p>{registeredMsg}</p>
                <button
                  type="button"
                  className="button login-primary"
                  onClick={() => switchMode("signin")}
                >
                  Back to sign in
                </button>
              </div>
            ) : (
              <form
                className="login-fields"
                onSubmit={regForm.handleSubmit((body) => {
                  if (!signingIn) registerMutation.mutate(body);
                })}
              >
                <div className="login-header">
                  <h2>Request a staff account</h2>
                  <p>
                    New accounts require Administrator approval before first
                    sign-in.
                  </p>
                </div>

                <div className="field-group">
                  <label htmlFor="reg-name">Full name</label>
                  <div className="input-shell">
                    <UserIcon
                      size={16}
                      className="input-icon"
                      aria-hidden="true"
                    />
                    <input
                      id="reg-name"
                      type="text"
                      placeholder="e.g., Sokha Chan"
                      {...regForm.register("name")}
                    />
                  </div>
                  {regForm.formState.errors.name && (
                    <ErrorMessage
                      error={new Error(regForm.formState.errors.name.message)}
                    />
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="reg-email">Email</label>
                  <div className="input-shell">
                    <Mail size={16} className="input-icon" aria-hidden="true" />
                    <input
                      id="reg-email"
                      type="email"
                      placeholder="staff@example.com"
                      {...regForm.register("email")}
                    />
                  </div>
                  {regForm.formState.errors.email && (
                    <ErrorMessage
                      error={new Error(regForm.formState.errors.email.message)}
                    />
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="reg-role">Position</label>
                  <div className="input-shell">
                    <Briefcase
                      size={16}
                      className="input-icon"
                      aria-hidden="true"
                    />
                    <select
                      id="reg-role"
                      {...regForm.register("requested_role")}
                    >
                      {REQUESTABLE_POSITIONS.map((pos) => (
                        <option key={pos.value} value={pos.value}>
                          {pos.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="login-reg-grid">
                  <div className="field-group">
                    <label htmlFor="reg-password">Password</label>
                    <div className="input-shell">
                      <Lock
                        size={16}
                        className="input-icon"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-password"
                        type={showPassword ? "text" : "password"}
                        placeholder="Min 8 chars"
                        {...regForm.register("password")}
                      />
                    </div>
                  </div>
                  <div className="field-group">
                    <label htmlFor="reg-confirm">Confirm</label>
                    <div className="input-shell">
                      <Lock
                        size={16}
                        className="input-icon"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-confirm"
                        type={showPassword ? "text" : "password"}
                        placeholder="Repeat"
                        {...regForm.register("confirmPassword")}
                      />
                    </div>
                  </div>
                </div>
                {regForm.formState.errors.password && (
                  <ErrorMessage
                    error={new Error(regForm.formState.errors.password.message)}
                  />
                )}
                {regForm.formState.errors.confirmPassword && (
                  <ErrorMessage
                    error={
                      new Error(
                        regForm.formState.errors.confirmPassword.message,
                      )
                    }
                  />
                )}

                <div className="field-group">
                  <label htmlFor="reg-note">Farm / team note (optional)</label>
                  <div className="input-shell">
                    <input
                      id="reg-note"
                      type="text"
                      placeholder="e.g., Zone 3 field monitoring team"
                      {...regForm.register("note")}
                    />
                  </div>
                </div>

                {registerMutation.isError && (
                  <ErrorMessage error={registerMutation.error} />
                )}

                <motion.button
                  type="submit"
                  className="button login-primary"
                  disabled={signingIn}
                  whileTap={reduceMotion ? undefined : { scale: 0.985 }}
                >
                  <span>
                    {registerMutation.isPending
                      ? "Submitting…"
                      : "Submit account request"}
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </motion.button>
              </form>
            )}
          </div>
        </motion.section>
      </div>

      <footer className="signin-footer">
        <span>YieldLab Cambodia · Multi-Crop Agricultural Intelligence</span>
      </footer>
    </main>
  );
}
