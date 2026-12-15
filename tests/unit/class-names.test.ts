import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn", () => {
  it("joins class strings and enabled conditional classes", () => {
    expect(cn("rounded-md", ["font-medium", { "text-white": true }])).toBe(
      "rounded-md font-medium text-white",
    );
  });

  it("omits disabled and absent classes", () => {
    expect(cn("block", false, undefined, null, { hidden: false })).toBe("block");
  });

  it("keeps the last conflicting utility within each variant", () => {
    expect(cn("px-2 sm:px-3", "px-4 sm:px-6")).toBe("px-4 sm:px-6");
  });

  it("returns an empty string when no classes apply", () => {
    expect(cn("", false, [])).toBe("");
  });
});
