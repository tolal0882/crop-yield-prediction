import { describe, expect, it } from "vitest";
import { useWorkspace } from "./workspace";

describe("global cascading filters", () => {
  it("clears child selections when a parent changes", () => {
    const store = useWorkspace.getState();
    store.clear();
    store.filter("location_id", "1");
    store.filter("farm_id", "10");
    store.filter("zone_id", "20");
    store.filter("block_id", "30");
    store.filter("cycle_id", "40");
    store.filter("batch_id", "50");
    store.filter("crop_id", "2");
    store.filter("variety_id", "3");
    store.filter("stage_id", "4");

    // Changing farm clears zone, block, cycle, and batch, while keeping crop hierarchy
    store.filter("farm_id", "11");
    let filters = useWorkspace.getState().filters;
    expect(filters.farm_id).toBe("11");
    expect(filters.zone_id).toBeUndefined();
    expect(filters.block_id).toBeUndefined();
    expect(filters.cycle_id).toBeUndefined();
    expect(filters.batch_id).toBeUndefined();
    expect(filters.crop_id).toBe("2");
    expect(filters.variety_id).toBe("3");

    // Changing crop clears variety and stage
    store.filter("crop_id", "5");
    filters = useWorkspace.getState().filters;
    expect(filters.crop_id).toBe("5");
    expect(filters.variety_id).toBeUndefined();
    expect(filters.stage_id).toBeUndefined();

    store.clear();
    expect(useWorkspace.getState().filters).toEqual({});
  });
});
