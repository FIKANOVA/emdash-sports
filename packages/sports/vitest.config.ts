// Two Vitest projects:
// - unit: pure modules and build checks, in Node.
// - plugin: the built plugin inside workerd through @emdash-cms/plugin-test
//   (Worker Loader, EmDash's production sandbox wrapper and PluginBridge).
import { emdashPluginTest } from "@emdash-cms/plugin-test/config";
import { defineConfig } from "vitest/config";

const dir = new URL(".", import.meta.url).pathname;

export default defineConfig({
	test: {
		projects: [
			{
				test: {
					name: "unit",
					include: ["tests/unit/**/*.test.ts"],
					environment: "node",
				},
			},
			{
				plugins: [emdashPluginTest({ dir })],
				test: {
					name: "plugin",
					include: ["tests/plugin/**/*.test.ts"],
					// One workerd isolate at a time keeps memory use low.
					fileParallelism: false,
					testTimeout: 60_000,
					hookTimeout: 60_000,
				},
			},
		],
	},
});
