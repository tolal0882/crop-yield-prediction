import { useEffect } from "react";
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
  navCrumbs: string[];
  setTheme: () => void;
  collapse: () => void;
  filter: (key: string, value: string) => void;
  setFilters: (patch: Filters) => void;
  clear: () => void;
  setNavCrumbs: (crumbs: string[]) => void;
};

export const useWorkspace = create<Workspace>()(
  persist(
    (set) => ({
      theme: "light",
      collapsed: false,
      filters: {},
      navCrumbs: [],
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
      clear: () => set({ filters: {} }),
      setNavCrumbs: (crumbs) => set({ navCrumbs: crumbs }),
    }),
    {
      name: "yieldlab-layout",
      partialize: ({ theme, collapsed }) => ({ theme, collapsed }),
    },
  ),
);

export function useNavCrumbs(crumbs: string[]) {
  const setNavCrumbs = useWorkspace((state) => state.setNavCrumbs);
  const key = crumbs.filter(Boolean).join("\u0000");
  useEffect(() => {
    setNavCrumbs(key ? key.split("\u0000") : []);
  }, [key, setNavCrumbs]);
  useEffect(() => () => setNavCrumbs([]), [setNavCrumbs]);
}
