// The first-start seeding in `pnpm dev` (scripts/dev-seed.mjs).

import { describe, expect, it } from "vitest";

import { ensureDevSeed } from "../scripts/dev-seed.mjs";

type Answer = { status: number; body?: unknown } | Error;

/** A fetch that replays answers in order and records the URLs asked for. */
function scriptedFetch(answers: Answer[]) {
	const asked: string[] = [];
	const fetch = async (url: string) => {
		asked.push(url.replace("http://localhost:4321", ""));
		const next = answers.shift();
		if (!next) throw new Error("unexpected request");
		if (next instanceof Error) throw next;
		return { status: next.status, json: async () => next.body };
	};
	return { fetch, asked };
}

describe("dev-seed", () => {
	it("calls EmDash's dev setup route when the database needs setup", async () => {
		const { fetch, asked } = scriptedFetch([
			{ status: 200, body: { success: true, data: { needsSetup: true, step: "start" } } },
			{ status: 200, body: { success: true, data: { userCreated: true } } },
		]);
		const result = await ensureDevSeed("http://localhost:4321/", { fetch, delayMs: 0 });
		expect(result).toEqual({ outcome: "seeded" });
		expect(asked).toEqual(["/_emdash/api/setup/status", "/_emdash/api/setup/dev-bypass"]);
	});

	it("does nothing once setup is complete, so locally deleted content stays deleted", async () => {
		const { fetch, asked } = scriptedFetch([{ status: 200, body: { success: true, data: { needsSetup: false } } }]);
		const result = await ensureDevSeed("http://localhost:4321", { fetch, delayMs: 0 });
		expect(result).toEqual({ outcome: "already-set-up" });
		expect(asked).toEqual(["/_emdash/api/setup/status"]);
	});

	it("retries while the dev server is still starting", async () => {
		const { fetch, asked } = scriptedFetch([
			new Error("ECONNREFUSED"),
			{ status: 503 },
			{ status: 200, body: { data: { needsSetup: true } } },
			{ status: 200, body: {} },
		]);
		const result = await ensureDevSeed("http://localhost:4321", { fetch, delayMs: 0, attempts: 5 });
		expect(result.outcome).toBe("seeded");
		expect(asked).toHaveLength(4);
	});

	it("gives up after the last attempt and says why", async () => {
		const { fetch } = scriptedFetch([
			{ status: 200, body: { data: { needsSetup: true } } },
			{ status: 500 },
			{ status: 200, body: { data: { needsSetup: true } } },
			{ status: 500 },
		]);
		const result = await ensureDevSeed("http://localhost:4321", { fetch, delayMs: 0, attempts: 2 });
		expect(result).toEqual({ outcome: "failed", detail: "dev setup answered 500" });
	});
});
