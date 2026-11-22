import { describe, expect, it } from "vitest";
import { InputError, parseCalendar, parseId, parseSlice } from "../../src/input";

describe("route input", () => {
	it("parses a slice from a query record or JSON body", () => {
		expect(parseSlice({ competition: " Fictional League ", season: "2026" })).toEqual({
			competition: "Fictional League",
			season: "2026",
			group: null,
		});
		expect(parseSlice({ competition: "Cup", season: 2026, pool: "A" })).toEqual({ competition: "Cup", season: "2026", group: "A" });
		expect(parseSlice({ competition: ["Cup", "Other"] }).competition).toBe("Cup");
	});

	it("rejects missing, oversized and control-character values", () => {
		expect(() => parseSlice({})).toThrow(InputError);
		expect(() => parseSlice(undefined)).toThrow(/competition is required/);
		expect(() => parseSlice({ competition: "x".repeat(201) })).toThrow(/not valid/);
		expect(() => parseSlice({ competition: "Cup\r\nX-Injected: 1" })).toThrow(/not valid/);
		expect(() => parseSlice({ competition: { $ne: 1 } })).toThrow(/must be text/);
		expect(() => parseSlice("Cup")).toThrow(/must be an object/);
	});

	it("parses ids and calendar targets", () => {
		expect(parseId({ id: "fx-1" })).toBe("fx-1");
		expect(() => parseId({})).toThrow(InputError);
		expect(parseCalendar({ id: "fx-1" })).toEqual({ id: "fx-1" });
		expect(parseCalendar({ competition: "Cup" })).toEqual({ slice: { competition: "Cup", season: null, group: null } });
	});
});
