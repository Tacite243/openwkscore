import { describe, expect, it } from "vitest";
import { OPENWKSCORE_SCHEMA_VERSION } from "./index";

describe("domain bootstrap", () => {
  it("exposes a valid schema version", () => {
    expect(OPENWKSCORE_SCHEMA_VERSION).toBe(1);
  });
});
