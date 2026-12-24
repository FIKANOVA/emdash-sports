// The sign-up pages' calls to Matchday, and reading the form.
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadSignup, postedForm, readSignupForm, requestSignup, useCode } from "../src/lib/reminders";

const ORIGIN = new URL("https://club.example.test/reminders");
const TOPICS = [
	{ id: "competitions", label: "match reminders and results" },
	{ id: "news", label: "club news" },
];

function locals(answer: unknown) {
	const handler = vi.fn(async (_id: string, _method: string, _path: string, _request: Request) => {
		if (answer instanceof Error) throw answer;
		return answer;
	});
	return { handler, emdash: { handlePublicPluginApiRoute: handler } };
}

function form(fields: Array<[string, string]>): FormData {
	const data = new FormData();
	for (const [key, value] of fields) data.append(key, value);
	return data;
}

afterEach(() => vi.restoreAllMocks());

describe("loadSignup", () => {
	it("reads Matchday's answer, wrapped or not", async () => {
		const data = { open: true, topics: TOPICS };
		expect(await loadSignup(locals({ success: true, data }), ORIGIN)).toEqual(data);
		expect(await loadSignup(locals({ success: true, data: { data } }), ORIGIN)).toEqual(data);
	});

	it("is closed when the club has not opened it, or Matchday is missing, old or failing", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const closed = { open: false, topics: [] };
		for (const answer of [
			{ success: true, data: { open: false, topics: TOPICS } },
			{ success: true, data: { open: true, topics: [] } },
			{ success: false, error: { message: "Route not found" } },
			new Error("boom"),
		]) {
			expect(await loadSignup(locals(answer), ORIGIN)).toEqual(closed);
		}
		expect(await loadSignup({}, ORIGIN)).toEqual(closed);
	});
});

describe("readSignupForm", () => {
	it("keeps only offered topics", () => {
		const read = readSignupForm(form([["email", " fan@example.test "], ["topics", "news"], ["topics", "secret"]]), TOPICS);
		expect(read).toEqual({ email: "fan@example.test", topics: ["news"], errors: {}, bot: false });
	});

	it("says what is missing", () => {
		expect(Object.keys(readSignupForm(form([]), TOPICS).errors)).toEqual(["email", "topics"]);
		expect(readSignupForm(form([["email", "nope"], ["topics", "news"]]), TOPICS).errors.email).toMatch(/like name@/);
	});

	it("spots the hidden field", () => {
		expect(readSignupForm(form([["website", "https://spam.example.test"]]), TOPICS).bot).toBe(true);
	});
});

describe("requestSignup", () => {
	it("posts the address and topics for email only", async () => {
		const l = locals({ success: true, data: { sent: true } });
		expect(await requestSignup(l, ORIGIN, { email: "fan@example.test", topics: ["news"] })).toBe(true);
		const [id, method, path, request] = l.handler.mock.calls[0]!;
		expect([id, method, path]).toEqual(["matchday", "POST", "subscribe"]);
		expect(await request.json()).toEqual({ email: "fan@example.test", topics: ["news"], channels: ["email"] });
	});

	it("is false when the email could not be sent", async () => {
		expect(await requestSignup(locals({ success: true, data: { sent: false } }), ORIGIN, { email: "a@example.test", topics: [] })).toBe(false);
	});

	it("logs neither the address nor the code when a call fails", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		await requestSignup(locals(new Error("fan@example.test")), ORIGIN, { email: "fan@example.test", topics: ["news"] });
		expect(JSON.stringify(log.mock.calls)).not.toContain("example.test");
	});
});

describe("useCode", () => {
	it.each([
		[{ success: true, data: { verified: true } }, "done"],
		[{ success: false, error: { message: "Token has expired" } }, "invalid"],
		[{ success: false, error: { message: "Unsubscribe code is not valid" } }, "invalid"],
		[{ success: false, error: { message: "D1 is overloaded" } }, "failed"],
	])("%j is %s", async (answer, expected) => {
		expect(await useCode(locals(answer), ORIGIN, "verify", "abc")).toBe(expected);
	});

	it("does not call Matchday without a usable code", async () => {
		const l = locals({ success: true, data: {} });
		expect(await useCode(l, ORIGIN, "verify", "")).toBe("invalid");
		expect(await useCode(l, ORIGIN, "verify", "x".repeat(257))).toBe("invalid");
		expect(l.handler).not.toHaveBeenCalled();
	});
});

describe("postedForm", () => {
	const post = (headers: Record<string, string>, body: BodyInit = form([["token", "abc"]])) => postedForm(new Request(ORIGIN, { method: "POST", body, headers }));

	it("reads a form from our own page", async () => {
		expect((await post({ "Sec-Fetch-Site": "same-origin" }))?.get("token")).toBe("abc");
		expect((await post({ Origin: ORIGIN.origin }))?.get("token")).toBe("abc");
	});

	it("ignores forms posted from anywhere else", async () => {
		expect(await post({ "Sec-Fetch-Site": "cross-site", Origin: ORIGIN.origin })).toBeNull();
		expect(await post({ Origin: "https://other.example.test" })).toBeNull();
		expect(await post({})).toBeNull();
	});

	it("is null for a page view or a body that is not a form", async () => {
		expect(await postedForm(new Request(ORIGIN))).toBeNull();
		expect(await post({ Origin: ORIGIN.origin, "Content-Type": "application/json" }, "{}")).toBeNull();
	});
});
