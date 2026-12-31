import { describe, expect, it } from "vitest";
import { queryString } from "./api";

describe("global filters", () => {
  it("encodes values and omits cleared filters", () => {
    expect(
      queryString({ farm_id: "3", province: "Kampong Cham", crop_id: "" }),
    ).toBe("?farm_id=3&province=Kampong+Cham");
    expect(queryString({ date_start: "" })).toBe("");
  });
});
