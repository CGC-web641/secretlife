import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ValidationError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";

const Schema = z.strictObject({
  name: z.string().min(1, "Enter your name"),
  address: z.strictObject({ city: z.string().min(1, "Enter a city") }),
});

describe("parseInput", () => {
  it("returns parsed data for valid input", () => {
    expect(parseInput(Schema, { name: "Nethmi", address: { city: "Kandy" } })).toEqual({
      name: "Nethmi",
      address: { city: "Kandy" },
    });
  });

  it("throws ValidationError with dotted field paths", () => {
    try {
      parseInput(Schema, { name: "", address: { city: "" } });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).fieldErrors).toEqual({
        name: ["Enter your name"],
        "address.city": ["Enter a city"],
      });
    }
  });

  it("reports unknown keys at the form level", () => {
    try {
      parseInput(Schema, { name: "a", address: { city: "b" }, isAdmin: true });
      expect.unreachable();
    } catch (error) {
      expect(Object.keys((error as ValidationError).fieldErrors ?? {})).toEqual(["_form"]);
    }
  });
});
