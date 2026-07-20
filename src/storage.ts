/**
 * Storage-layer utilities.
 *
 * Copied (not cross-imported) from dashcommerce's
 * `src/util/storage.ts` — these are separate npm packages, and a
 * sandboxed plugin should not depend on another plugin's internals.
 */

/**
 * Minimal shape of `PluginContext.storage[collection]` this package
 * relies on. `emdash/plugin` is a type-only subpath (see plugin-types.ts's
 * header comment) and does not re-export the full `StorageCollection`
 * interface from the runtime package — only `PluginContext`,
 * `SandboxedPlugin`, and friends. We declare the narrow slice we
 * actually use locally rather than importing from `emdash` (the
 * runtime package), which would pull a Node-ful dependency into this
 * sandboxed plugin's bundle.
 */
export interface StorageCollection<T = unknown> {
	get(id: string): Promise<T | null>;
	put(id: string, data: T): Promise<void>;
	delete(id: string): Promise<boolean>;
	exists(id: string): Promise<boolean>;
	getMany(ids: string[]): Promise<Map<string, T>>;
	putMany(items: Array<{ id: string; data: T }>): Promise<void>;
	deleteMany(ids: string[]): Promise<number>;
	query(options?: {
		where?: Record<string, unknown>;
		orderBy?: Record<string, "asc" | "desc">;
		limit?: number;
		cursor?: string;
	}): Promise<{ items: Array<{ id: string; data: T }>; cursor?: string; hasMore: boolean }>;
	count(where?: Record<string, unknown>): Promise<number>;
}

/**
 * Best-effort detection of a unique-index violation from a storage put
 * that failed. emdash's storage adapters surface these as messages
 * containing "unique", "constraint", or "duplicate" — no structured
 * error code today. If the adapter surface evolves, update this
 * function in one place.
 */
export function isUniqueViolation(err: unknown): boolean {
	if (!err) return false;
	const msg =
		err instanceof Error ? err.message : typeof err === "string" ? err : "";
	return /unique|constraint|duplicate/i.test(msg);
}
