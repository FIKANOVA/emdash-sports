// Checks on the starter's tooling: the first-start seeding in `pnpm dev`
// (scripts/dev-seed.mjs) and the standalone export (scripts/export-template.mjs).

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { ensureDevSeed } from "../scripts/dev-seed.mjs";
import { exportTemplate, standalonePackageJson } from "../scripts/export-template.mjs";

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

describe("export-template", () => {
	let dir = "";
	afterEach(() => {
		if (dir) rmSync(dir, { recursive: true, force: true });
		dir = "";
	});

	it("replaces workspace ranges with published version ranges", () => {
		const out = standalonePackageJson(
			{
				name: "@matchsheet/template-club",
				dependencies: { astro: "^7.3.2", "@matchsheet/sports": "workspace:*" },
				devDependencies: { vitest: "^4.1.12" },
			},
			(name) => (name === "@matchsheet/sports" ? "0.2.0" : "9.9.9"),
		);
		expect(out.name).toBe("matchsheet-club-site");
		expect(out.dependencies).toEqual({ astro: "^7.3.2", "@matchsheet/sports": "^0.2.0" });
		expect(out.devDependencies).toEqual({ vitest: "^4.1.12" });
	});

	it("copies a standalone starter with no workspace references and no local state", () => {
		dir = mkdtempSync(join(tmpdir(), "matchsheet-export-"));
		const dest = exportTemplate(join(dir, "club"));
		const pkg = readFileSync(join(dest, "package.json"), "utf8");
		expect(pkg).not.toContain("workspace:");
		expect(JSON.parse(pkg).dependencies["@matchsheet/roles"]).toMatch(/^\^\d+\.\d+\.\d+/);
		for (const kept of ["seed/seed.json", "club-config.mjs", "wrangler.jsonc", "src", "scripts/dev-seed.mjs", ".gitignore"]) {
			expect(existsSync(join(dest, kept)), kept).toBe(true);
		}
		for (const dropped of ["node_modules", "dist", ".wrangler", ".astro"]) {
			expect(existsSync(join(dest, dropped)), dropped).toBe(false);
		}
		// Nothing in the copy may reach back into the monorepo.
		expect(readFileSync(join(dest, "club-config.mjs"), "utf8")).not.toMatch(/\.\.\/\.\.\//);
	});

	it("refuses to copy over a non-empty directory", () => {
		dir = mkdtempSync(join(tmpdir(), "matchsheet-export-"));
		exportTemplate(join(dir, "club"));
		expect(() => exportTemplate(join(dir, "club"))).toThrow(/not empty/);
	});
});
