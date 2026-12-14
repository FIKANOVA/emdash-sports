// store.ts: the demo account's database access, through the Kysely instance
// EmDash gives routes (locals.emdash.db) and the reset (runtime.db). Every
// query is parameterised and pinned to DEMO_EMAIL; nothing here can read or
// change another user.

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

export function kyselyVisitorStore(db: Db): VisitorStore {
	return {
		async listDemoUsers() {
			const rows = await db.selectFrom("users").select(["id", "email", "role"]).where("email", "=", DEMO_EMAIL).execute();
			return rows.map((r) => ({ id: r.id, email: r.email, role: r.role }));
		},
		async listMediaBy(userId: string) {
			const rows = await db.selectFrom("media").select("id").where("author_id", "=", userId).execute();
			return rows.map((r) => r.id);
		},
		async deleteUser(id: string) {
			// Credentials (passkeys), auth, API and OAuth tokens and edit locks
			// go with the row (ON DELETE CASCADE); bylines and comments keep
			// their text with the user link cleared (ON DELETE SET NULL).
			await db.deleteFrom("users").where("id", "=", id).where("email", "=", DEMO_EMAIL).execute();
		},
	};
}
