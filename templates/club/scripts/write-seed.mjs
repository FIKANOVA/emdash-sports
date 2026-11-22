// write-seed.mjs: write a generated seed to disk, or check that it is current.
//
//   node scripts/write-seed.mjs            writes seed/seed.json for this template
//   node scripts/write-seed.mjs --check    exits 1 if seed/seed.json is out of date
//
// apps/demo calls `writeSeed()` with its own seed and path.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Stable JSON text for a seed, with a trailing newline. */
export function seedText(seed) {
	return `${JSON.stringify(seed, null, "\t")}\n`;
}

/**
 * @param {unknown} seed
 * @param {string} path absolute path of the seed file
 * @param {boolean} check only compare, do not write
 * @returns {boolean} true when the file matches (or was written)
 */
export function writeSeed(seed, path, check) {
	const text = seedText(seed);
	if (check) {
		let current = "";
		try {
			current = readFileSync(path, "utf8");
		} catch {
			// Missing file counts as out of date.
		}
		if (current !== text) {
			console.error(`${path} is out of date. Run the seed writer without --check and commit the result.`);
			return false;
		}
		console.log(`${path} is up to date.`);
		return true;
	}
	writeFileSync(path, text);
	console.log(`Wrote ${path}`);
	return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const { templateSeed } = await import("./template-seed.mjs");
	const path = fileURLToPath(new URL("../seed/seed.json", import.meta.url));
	const ok = writeSeed(templateSeed(), path, process.argv.includes("--check"));
	process.exit(ok ? 0 : 1);
}
