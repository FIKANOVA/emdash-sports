// export-template.mjs: copy this starter out of the MatchSheet monorepo into
// a standalone directory that installs on its own.
//
//   node scripts/export-template.mjs <target-dir> [--force]
//
// Inside the monorepo the three plugins are `workspace:*` dependencies,
// which only pnpm in this workspace understands. The export replaces each
// with a caret range of the plugin's current version (for example ^0.2.0),
// so `pnpm install` in the target fetches the published packages. Publish
// those versions to npm first.
//
// Copied: everything except build output, local state, installed packages
// and this script with its test. Added: scripts/standalone/ (README
// introduction, pnpm settings, screenshot) and the repository's licence.
// The target must be empty unless --force is given.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const templateDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(templateDir, "../..");

/** Never copied: generated, local or installed. */
export const EXCLUDED = new Set([
	"node_modules",
	"dist",
	".astro",
	".wrangler",
	".emdash",
	".dev.vars",
	".env",
	// Reports from the browser and Lighthouse checks.
	"test-results",
	"playwright-report",
	"lighthouse-report",
	// Only useful inside the monorepo.
	"export-template.mjs",
	"export-template.test.ts",
	"standalone",
]);

/**
 * The public README: the standalone introduction, then the starter's own
 * README without its introduction and its monorepo section.
 *
 * @param {string} intro
 * @param {string} readme
 */
export function standaloneReadme(intro, readme) {
	const body = readme.indexOf("## What you get");
	const from = readme.indexOf("## Using the template outside this repository");
	const to = readme.indexOf("## Deploy to Cloudflare");
	if (body < 0 || from < body || to < from) throw new Error("README.md headings changed: update standaloneReadme().");
	return intro.trimEnd() + "\n\n" + readme.slice(body, from) + readme.slice(to);
}

/** Where each workspace package lives, so its version can be read. */
const WORKSPACE_PACKAGES = {
	"@matchsheet/sports": "packages/sports",
	"@matchsheet/matchday": "packages/matchday",
	"@matchsheet/roles": "packages/roles",
	"@matchsheet/core": "packages/core",
};

/**
 * Turn the template's package.json into a standalone one: workspace:
 * ranges become ^<version>; the package is no longer private to the repo.
 *
 * @param {Record<string, unknown>} pkg
 * @param {(name: string) => string} versionOf
 * @param {string} [packageManager] the monorepo's pinned pnpm
 * @returns {Record<string, unknown>}
 */
export function standalonePackageJson(pkg, versionOf, packageManager) {
	/** @param {unknown} deps */
	const rewrite = (deps) => {
		if (!deps || typeof deps !== "object") return deps;
		return Object.fromEntries(
			Object.entries(deps).map(([name, range]) =>
				typeof range === "string" && range.startsWith("workspace:") ? [name, `^${versionOf(name)}`] : [name, range],
			),
		);
	};
	return {
		...pkg,
		name: "matchsheet-club-template",
		...(packageManager ? { packageManager } : {}),
		dependencies: rewrite(pkg.dependencies),
		devDependencies: rewrite(pkg.devDependencies),
	};
}

/** @param {string} name */
export function workspaceVersion(name) {
	const dir = WORKSPACE_PACKAGES[/** @type {keyof typeof WORKSPACE_PACKAGES} */ (name)];
	if (!dir) throw new Error(`${name} is a workspace dependency this script does not know about`);
	const pkg = JSON.parse(readFileSync(join(repoRoot, dir, "package.json"), "utf8"));
	return String(pkg.version);
}

/**
 * @param {string} target
 * @param {{ force?: boolean }} [options]
 */
export function exportTemplate(target, options = {}) {
	const dest = resolve(target);
	if (dest === templateDir || dest.startsWith(`${templateDir}/`)) throw new Error("Choose a target outside templates/club.");
	if (existsSync(dest) && readdirSync(dest).length > 0 && !options.force) {
		throw new Error(`${dest} is not empty (add --force to copy over it).`);
	}
	mkdirSync(dest, { recursive: true });
	cpSync(templateDir, dest, {
		recursive: true,
		filter: (src) => !EXCLUDED.has(basename(src)) && !src.endsWith(".db"),
	});
	const extras = join(templateDir, "scripts/standalone");
	cpSync(join(extras, "pnpm-workspace.yaml"), join(dest, "pnpm-workspace.yaml"));
	cpSync(join(extras, "docs"), join(dest, "docs"), { recursive: true });
	cpSync(join(repoRoot, "LICENSE"), join(dest, "LICENSE"));
	/** @param {string} file */
	const text = (file) => readFileSync(file, "utf8");
	writeFileSync(join(dest, "README.md"), standaloneReadme(text(join(extras, "README-intro.md")), text(join(templateDir, "README.md"))));

	const { packageManager } = JSON.parse(text(join(repoRoot, "package.json")));
	const pkg = standalonePackageJson(JSON.parse(text(join(templateDir, "package.json"))), workspaceVersion, packageManager);
	writeFileSync(join(dest, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
	return dest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const [target] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
	if (!target) {
		console.error("Usage: node scripts/export-template.mjs <target-dir> [--force]");
		process.exit(1);
	}
	const dest = exportTemplate(target, { force: process.argv.includes("--force") });
	console.log(`Exported the club starter to ${dest}. Next: cd there, then pnpm install && pnpm build.`);
}
