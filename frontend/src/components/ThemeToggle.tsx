import { flushSync } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Moon, Sun } from "lucide-react";
import { useWorkspace } from "../stores/workspace";

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => ViewTransitionLike;
};

let fallbackTimer: number | undefined;
let transitionSeq = 0;

export function ThemeToggle({
  variant = "icon",
}: {
  variant?: "icon" | "pill";
}) {
  const { theme, setTheme } = useWorkspace();
  const reduceMotion = useReducedMotion();

  function handleToggle() {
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
      const seq = ++transitionSeq;
      root.dataset.themeTransition =
        nextTheme === "dark" ? "to-dark" : "to-light";

      const transition = doc.startViewTransition(() => {
        root.dataset.theme = nextTheme;
        flushSync(() => {
          setTheme();
        });
      });

      transition.finished.finally(() => {
        if (seq === transitionSeq) {
          delete root.dataset.themeTransition;
        }
      });
      return;
    }

    root.classList.add("theme-transitioning");
    window.clearTimeout(fallbackTimer);
    root.dataset.theme = nextTheme;
    setTheme();
    fallbackTimer = window.setTimeout(() => {
      root.classList.remove("theme-transitioning");
    }, 1150);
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
              reduceMotion
                ? false
                : { opacity: 0, y: 10, rotate: -110, scale: 0.55 }
            }
            animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
            exit={
              reduceMotion
                ? undefined
                : { opacity: 0, y: -10, rotate: 110, scale: 0.55 }
            }
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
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
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={theme}
              className="theme-pill-text"
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            >
              {theme === "light" ? "Dark" : "Light"}
            </motion.span>
          </AnimatePresence>
        </span>
      )}
    </button>
  );
}
