// Minimal typings for the few Node and Vite APIs the tests use. @types/node
// and vite/client are not dependencies of this package, and the tests need
// only these signatures.
interface ImportMeta {
	readonly url: string;
	glob<T>(pattern: string, options: { query: string; import: string; eager: true }): Record<string, T>;
}

declare module "node:fs/promises" {
	export function readFile(path: string, encoding: "utf8"): Promise<string>;
	export function mkdtemp(prefix: string): Promise<string>;
	export function rm(path: string, options: { recursive: boolean; force: boolean }): Promise<void>;
}

declare module "node:os" {
	export function tmpdir(): string;
}
