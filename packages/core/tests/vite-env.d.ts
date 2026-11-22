// Minimal typing for Vite's import.meta.glob, used by purity.test.ts.
// The full vite/client types are not a dependency of this package.
interface ImportMeta {
	glob<T>(pattern: string, options: { query: string; import: string; eager: true }): Record<string, T>;
}
