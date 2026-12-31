import { flushSync } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Moon, Sun } from "lucide-react";
import { useWorkspace } from "../stores/workspace";

type ViewTransitionLike = {
  ready: Promise<void>;
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => ViewTransitionLike;
};

let fallbackTimer: number | undefined;

export function ThemeToggle({
  variant = "icon",
}: {
  variant?: "icon" | "pill";
}) {
  const { theme, setTheme } = useWorkspace();
  const reduceMotion = useReducedMotion();

  function handleToggle(event: React.MouseEvent<HTMLButtonElement>) {
    const root = document.documentElement;
    const nextTheme = theme === "light" ? "dark" : "light";
    const prefersReduced =
      reduceMotion ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      root.dataset.theme = nextTheme;
      setTheme();
      return;
    }

    const doc = document as ViewTransitionDocument;
    if (typeof doc.startViewTransition === "function") {
      const rect = event.currentTarget.getBoundingClientRect();
      const x = event.clientX > 0 ? event.clientX : rect.left + rect.width / 2;
      const y = event.clientY > 0 ? event.clientY : rect.top + rect.height / 2;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      const transition = doc.startViewTransition(() => {
        root.dataset.theme = nextTheme;
        flushSync(() => {
          setTheme();
        });
      });

      transition.ready
        .then(() => {
          root.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 560,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              pseudoElement: "::view-transition-new(root)",
            },
          );
        })
        .catch(() => {});
      return;
    }

    root.classList.add("theme-transitioning");
    window.clearTimeout(fallbackTimer);
    root.dataset.theme = nextTheme;
    setTheme();
    fallbackTimer = window.setTimeout(() => {
      root.classList.remove("theme-transitioning");
    }, 460);
  }

  const iconSize = variant === "pill" ? 16 : 19;

  return (
    <button
      type="button"
      className={
        variant === "pill"
          ? "liquid-pill theme-pill"
          : "icon-button theme-button"
      }
      title="Toggle color theme"
      aria-label="Toggle color theme"
      onClick={handleToggle}
    >
      <span className="theme-icon-slot" aria-hidden="true">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={theme}
            className="theme-icon-inner"
            initial={
              reduceMotion ? false : { opacity: 0, rotate: -70, scale: 0.6 }
            }
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={
              reduceMotion ? undefined : { opacity: 0, rotate: 70, scale: 0.6 }
            }
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {theme === "light" ? (
              <Moon size={iconSize} />
            ) : (
              <Sun size={iconSize} />
            )}
          </motion.span>
        </AnimatePresence>
      </span>
      {variant === "pill" && (
        <span className="theme-pill-label">
          {theme === "light" ? "Dark" : "Light"}
        </span>
      )}
    </button>
  );
}
