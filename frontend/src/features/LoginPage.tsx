import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  Sparkles,
  Sun,
} from "lucide-react";
import { api, post } from "../services/api";
import { useWorkspace } from "../stores/workspace";
import { Brand } from "../components/Brand";
import { ErrorMessage } from "../components/glass/Feedback";
import { LoginScene3D } from "./LoginScene3D";

const credentials = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export function SignIn() {
  const data = useQueryClient();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const { theme, setTheme, clear: clearFilters } = useWorkspace();
  const [showPassword, setShowPassword] = useState(false);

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

  function handleCardMove(event: React.PointerEvent<HTMLFormElement>) {
    if (reduceMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const mx = ((event.clientX - rect.left) / rect.width) * 100;
    const my = ((event.clientY - rect.top) / rect.height) * 100;
    event.currentTarget.style.setProperty("--mx", `${mx}%`);
    event.currentTarget.style.setProperty("--my", `${my}%`);
  }

  return (
    <main className="signin-stage">
      <div className="signin-ambient" aria-hidden="true">
        <span className="ambient-blob blob-one" />
        <span className="ambient-blob blob-two" />
        <span className="ambient-blob blob-three" />
        <div className="signin-grain" />
      </div>

      <header className="signin-topbar">
        <Brand className="signin-brand" />
        <button
          type="button"
          className="liquid-pill theme-pill"
          title="Toggle color theme"
          aria-label="Toggle color theme"
          onClick={setTheme}
        >
          {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
          <span>{theme === "light" ? "Dark" : "Light"}</span>
        </button>
      </header>

      <div className="signin-layout">
        <motion.section
          className="signin-showcase"
          initial={reduceMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        >
          <p className="signin-eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            PURSAT PROVINCE · CAMBODIA
          </p>
          <h1>Agricultural intelligence, grounded in the field.</h1>
          <p className="signin-lead">
            Multi-crop field monitoring, QA/QC logs, verified harvest tracking,
            and cutoff-specific yield experiments in one workspace.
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
          <form
            className="liquid-card login-form"
            onPointerMove={handleCardMove}
            onSubmit={form.handleSubmit((body) => {
              if (!signingIn) {
                demoSignIn.reset();
                signIn.mutate(body);
              }
            })}
          >
            <div className="login-sheen" aria-hidden="true" />
            <div className="login-header">
              <h2>Sign in to YieldLab</h2>
              <p>Access your farm records, trials, and harvest analytics.</p>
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
                  aria-label={showPassword ? "Hide password" : "Show password"}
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

            {demoSignIn.isError && <ErrorMessage error={demoSignIn.error} />}
          </form>
        </motion.section>
      </div>

      <footer className="signin-footer">
        <span>YieldLab Cambodia · Royal University of Phnom Penh</span>
      </footer>
    </main>
  );
}
