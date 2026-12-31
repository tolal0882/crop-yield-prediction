import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Filters } from "../services/api";

type Workspace = {
  theme: "light" | "dark";
  collapsed: boolean;
  filters: Filters;
  setTheme: () => void;
  collapse: () => void;
  filter: (key: string, value: string) => void;
  clear: () => void;
};

export const useWorkspace = create<Workspace>()(
  persist(
    (set) => ({
      theme: "light",
      collapsed: false,
      filters: {},
      setTheme: () =>
        set((state) => ({ theme: state.theme === "light" ? "dark" : "light" })),
      collapse: () => set((state) => ({ collapsed: !state.collapsed })),
      filter: (key, value) =>
        set((state) => ({ filters: { ...state.filters, [key]: value } })),
      clear: () => set({ filters: {} }),
    }),
    {
      name: "yieldlab-layout",
      partialize: ({ theme, collapsed }) => ({ theme, collapsed }),
    },
  ),
);
