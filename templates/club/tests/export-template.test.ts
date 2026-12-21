// The standalone export (scripts/export-template.mjs). Not part of the copy.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { exportTemplate, standalonePackageJson } from "../scripts/export-template.mjs";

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
		expect(out.name).toBe("matchsheet-club-template");
		expect(out.dependencies).toEqual({ astro: "^7.3.2", "@matchsheet/sports": "^0.2.0" });
		expect(out.devDependencies).toEqual({ vitest: "^4.1.12" });
	});

	it("copies a standalone starter with no workspace references and no local state", () => {
		dir = mkdtempSync(join(tmpdir(), "matchsheet-export-"));
		const dest = exportTemplate(join(dir, "club"));
		const pkg = readFileSync(join(dest, "package.json"), "utf8");
		expect(pkg).not.toContain("workspace:");
		expect(JSON.parse(pkg).dependencies["@matchsheet/roles"]).toMatch(/^\^\d+\.\d+\.\d+/);
		for (const kept of ["seed/seed.json", "club-config.mjs", "wrangler.jsonc", "src", "scripts/dev-seed.mjs", ".gitignore", "LICENSE", "pnpm-workspace.yaml", "docs/screenshot.webp"]) {
			expect(existsSync(join(dest, kept)), kept).toBe(true);
		}
		for (const dropped of ["node_modules", "dist", ".wrangler", ".astro", "scripts/export-template.mjs", "scripts/standalone", "tests/export-template.test.ts"]) {
			expect(existsSync(join(dest, dropped)), dropped).toBe(false);
		}
		// Nothing in the copy may reach back into the monorepo.
		expect(readFileSync(join(dest, "club-config.mjs"), "utf8")).not.toMatch(/\.\.\/\.\.\//);
		const readme = readFileSync(join(dest, "README.md"), "utf8");
		expect(readme).toContain("deploy.workers.cloudflare.com/?url=https://github.com/FIKANOVA/matchsheet-club-template");
		expect(readme).toContain("Workers Paid");
		expect(readme).not.toContain("export-template");
	});

	it("refuses to copy over a non-empty directory", () => {
		dir = mkdtempSync(join(tmpdir(), "matchsheet-export-"));
		exportTemplate(join(dir, "club"));
		expect(() => exportTemplate(join(dir, "club"))).toThrow(/not empty/);
	});
});
