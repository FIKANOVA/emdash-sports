// store.ts: the demo account's database access, through the Kysely instance
// EmDash gives routes (locals.emdash.db) and the reset (runtime.db). Every
// query is parameterised and pinned to DEMO_EMAIL; nothing here can read or
// change another user.

import { getAuthProviderStorage } from "emdash/api/route-utils";
import type { EmDashRuntime } from "emdash/middleware";

import { CONTRIBUTOR, DEMO_EMAIL, DEMO_NAME, type DemoUser, type UserStore } from "./core";
import type { VisitorStore } from "./cleanup";

type Db = EmDashRuntime["db"];

export function kyselyUserStore(db: Db): UserStore {
	return {
		async findDemoUser(): Promise<DemoUser | null> {
			const row = await db
				.selectFrom("users")
				.select(["id", "email", "role", "disabled"])
				.where("email", "=", DEMO_EMAIL)
				.executeTakeFirst();
			return row ? { id: row.id, email: row.email, role: row.role, disabled: row.disabled === 1 } : null;
		},
		async createDemoUser(id: string): Promise<void> {
			const now = new Date().toISOString();
			await db
				.insertInto("users")
				.values({
					id,
					email: DEMO_EMAIL,
					name: DEMO_NAME,
					avatar_url: null,
					role: CONTRIBUTOR,
					email_verified: 1,
					data: null,
					disabled: 0,
					created_at: now,
					updated_at: now,
				})
				.execute();
		},
		async touchLogin(id: string): Promise<void> {
			await db
				.updateTable("users")
				.set({ last_login_at: new Date().toISOString() })
				.where("id", "=", id)
				.where("email", "=", DEMO_EMAIL)
				.execute();
		},
	};
}

/** Content-table names come from config/roles.json; check them before use anyway. */
const COLLECTION_SLUG = /^[a-z][a-z0-9_]{0,63}$/;

/**
 * Content tables (`ec_<collection>`) are created at run time, so they are not
 * in EmDash's Database type. Every one has `id` and `author_id`, as the
 * media table does, so "media" stands in for the name to keep Kysely's
 * types; only those two columns are used.
 */
function contentTable(collection: string): "media" {
	if (!COLLECTION_SLUG.test(collection)) throw new Error(`unexpected collection name: ${collection}`);
	return `ec_${collection}` as "media";
}

/** Entries the account has added in these collections (trashed ones included). */
export async function countDemoContent(db: Db, userId: string, collections: readonly string[]): Promise<number> {
	let total = 0;
	for (const collection of collections) {
		const row = await db
			.selectFrom(contentTable(collection))
			.select((eb) => eb.fn.countAll<number>().as("n"))
			.where("author_id", "=", userId)
			.executeTakeFirst();
		total += Number(row?.n ?? 0);
	}
	return total;
}

/** Media items the account has uploaded. */
export async function countDemoMedia(db: Db, userId: string): Promise<number> {
	const row = await db
		.selectFrom("media")
		.select((eb) => eb.fn.countAll<number>().as("n"))
		.where("author_id", "=", userId)
		.executeTakeFirst();
	return Number(row?.n ?? 0);
}

export function kyselyVisitorStore(db: Db): VisitorStore {
	// Ids of demo accounts whose clean-up did not finish, kept in EmDash's
	// auth provider storage (namespace auth:demo) so the next reset can find
	// what they left even after the user row is gone.
	const leftovers = getAuthProviderStorage(db, "demo", { leftovers: { indexes: [] } }).leftovers!;
	return {
		async listDemoUsers() {
			const rows = await db.selectFrom("users").select(["id", "email", "role"]).where("email", "=", DEMO_EMAIL).execute();
			return rows.map((r) => ({ id: r.id, email: r.email, role: r.role }));
		},
		async listLeftovers() {
			const page = await leftovers.query({ limit: 100 });
			return page.items.map((item) => item.id);
		},
		async addLeftover(id: string) {
			await leftovers.put(id, { since: new Date().toISOString() });
		},
		async removeLeftover(id: string) {
			await leftovers.delete(id);
		},
		async disableUser(id: string) {
			// EmDash refuses every session of a disabled user at once.
			await db.updateTable("users").set({ disabled: 1 }).where("id", "=", id).where("email", "=", DEMO_EMAIL).execute();
		},
		async deleteDiscussions(id: string) {
			const comments = await db.deleteFrom("_emdash_editorial_comments").where("author_id", "=", id).executeTakeFirst();
			const threads = await db.deleteFrom("_emdash_editorial_threads").where("created_by", "=", id).executeTakeFirst();
			const publicComments = await db.deleteFrom("_emdash_comments").where("author_user_id", "=", id).executeTakeFirst();
			return Number(comments.numDeletedRows) + Number(threads.numDeletedRows) + Number(publicComments.numDeletedRows);
		},
		async listContentBy(collection: string, userId: string) {
			const rows = await db.selectFrom(contentTable(collection)).select("id").where("author_id", "=", userId).execute();
			return rows.map((r) => r.id);
		},
		async listMediaBy(userId: string) {
			const rows = await db.selectFrom("media").select("id").where("author_id", "=", userId).execute();
			return rows.map((r) => r.id);
		},
		async deleteUser(id: string) {
			// Credentials (passkeys), auth, API and OAuth tokens and edit locks
			// go with the row (ON DELETE CASCADE).
			await db.deleteFrom("users").where("id", "=", id).where("email", "=", DEMO_EMAIL).execute();
		},
	};
}
