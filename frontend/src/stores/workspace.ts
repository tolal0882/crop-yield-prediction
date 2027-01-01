import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Filters } from "../services/api";

const CASCADE_CHILDREN: Record<string, string[]> = {
  country: [
    "province",
    "district",
    "commune",
    "village",
    "location_id",
    "farm_id",
    "zone_id",
    "block_id",
    "batch_id",
    "cycle_id",
  ],
  province: [
    "district",
    "commune",
    "village",
    "location_id",
    "farm_id",
    "zone_id",
    "block_id",
    "batch_id",
    "cycle_id",
  ],
  district: [
    "commune",
    "village",
    "location_id",
    "farm_id",
    "zone_id",
    "block_id",
    "batch_id",
    "cycle_id",
  ],
  commune: [
    "village",
    "location_id",
    "farm_id",
    "zone_id",
    "block_id",
    "batch_id",
    "cycle_id",
  ],
  location_id: ["farm_id", "zone_id", "block_id", "batch_id", "cycle_id"],
  farm_id: ["zone_id", "block_id", "batch_id", "cycle_id"],
  zone_id: ["block_id", "batch_id"],
  block_id: ["batch_id"],
  cycle_id: ["batch_id"],
  crop_id: ["variety_id", "stage_id"],
  variety_id: ["stage_id"],
};

type Workspace = {
  theme: "light" | "dark";
  collapsed: boolean;
  filters: Filters;
  viewAsRole: string | null;
  setTheme: () => void;
  collapse: () => void;
  filter: (key: string, value: string) => void;
  setFilters: (patch: Filters) => void;
  setViewAsRole: (role: string | null) => void;
  clear: () => void;
};

export const useWorkspace = create<Workspace>()(
  persist(
    (set) => ({
      theme: "light",
      collapsed: false,
      filters: {},
      viewAsRole: null,
      setTheme: () =>
        set((state) => ({ theme: state.theme === "light" ? "dark" : "light" })),
      collapse: () => set((state) => ({ collapsed: !state.collapsed })),
      filter: (key, value) =>
        set((state) => {
          const next: Filters = { ...state.filters };
          if (value === "") {
            delete next[key];
          } else {
            next[key] = value;
          }
          if (state.filters[key] !== value) {
            for (const child of CASCADE_CHILDREN[key] ?? []) {
              delete next[child];
            }
          }
          return { filters: next };
        }),
      setFilters: (patch) =>
        set((state) => {
          const next: Filters = { ...state.filters };
          for (const [key, value] of Object.entries(patch)) {
            if (value === "") delete next[key];
            else next[key] = value;
          }
          return { filters: next };
        }),
      setViewAsRole: (role) => set({ viewAsRole: role }),
      clear: () => set({ filters: {}, viewAsRole: null }),
    }),
    {
      name: "yieldlab-layout",
      partialize: ({ theme, collapsed }) => ({ theme, collapsed }),
    },
  ),
);
