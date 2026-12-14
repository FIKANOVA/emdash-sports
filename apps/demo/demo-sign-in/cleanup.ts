// cleanup.ts: the nightly reset's account clean-up. worker/index.ts runs it
// first, in its own try, before and independent of the content reset.
//
// For each demo account, the account is dealt with before anything it made,
// so nothing a visitor leaves behind can keep it alive:
// 1. its id is recorded (auth provider storage), so what it made can still
//    be found by author id after the user row is gone;
// 2. it is disabled, which EmDash applies to every session at once;
// 3. its editorial threads and comments, and any public comments, are
//    deleted (they could mention staff and volunteers);
// 4. entries it added in the demo's collections are trashed and
//    permanently deleted through EmDash's content handlers;
// 5. its uploads are deleted through EmDash's media handler (R2 file and
//    library row);
// 6. its MatchSheet Roles assignments are removed;
// 7. the user row is deleted, whatever happened in 3 to 6. If any of those
//    failed, the recorded id stays, and the next reset tries again.
//
// Safety: only users with DEMO_EMAIL are touched, and only while their role
// is Contributor or lower. An account at that address with a higher role is
// reported and left alone.

import { CONTRIBUTOR, DEMO_COLLECTIONS, type PluginRoutes, removeDemoAssignments } from "./core";

export interface VisitorStore {
	listDemoUsers(): Promise<Array<{ id: string; email: string; role: number }>>;
	listLeftovers(): Promise<string[]>;
	addLeftover(id: string): Promise<void>;
	removeLeftover(id: string): Promise<void>;
	disableUser(id: string): Promise<void>;
	deleteDiscussions(id: string): Promise<number>;
	listContentBy(collection: string, userId: string): Promise<string[]>;
	listMediaBy(userId: string): Promise<string[]>;
	deleteUser(id: string): Promise<void>;
}

type HandlerResult = { success: boolean; error?: { message?: string } };

export interface CleanupRuntime extends PluginRoutes {
	handleMediaDelete(id: string): Promise<HandlerResult>;
	handleContentDelete(collection: string, id: string): Promise<HandlerResult>;
	handleContentPermanentDelete(collection: string, id: string): Promise<HandlerResult>;
}

export interface VisitorCleanupReport {
	users: number;
	content: number;
	media: number;
	discussions: number;
	errors: string[];
}

function message(result: HandlerResult): string {
	return result.error?.message ?? "failed without a message";
}

export async function removeDemoVisitors(store: VisitorStore, runtime: CleanupRuntime): Promise<VisitorCleanupReport> {
	const report: VisitorCleanupReport = { users: 0, content: 0, media: 0, discussions: 0, errors: [] };
	const fail = (text: string) => {
		report.errors.push(text);
		return false;
	};

	let live: Array<{ id: string; email: string; role: number }> = [];
	try {
		live = await store.listDemoUsers();
	} catch (error) {
		fail(`demo account: could not list (${String(error)})`);
	}
	let leftovers: string[] = [];
	try {
		leftovers = await store.listLeftovers();
	} catch (error) {
		fail(`demo account leftovers: could not list (${String(error)})`);
	}

	// Step 1 and 2 for every account before cleaning any of them up.
	const accounts: string[] = [];
	for (const user of live) {
		if (user.role > CONTRIBUTOR) {
			fail(`demo account ${user.id} has role ${user.role}; left alone`);
			continue;
		}
		try {
			await store.addLeftover(user.id);
		} catch (error) {
			fail(`demo account ${user.id}: could not record (${String(error)})`);
		}
		try {
			await store.disableUser(user.id);
		} catch (error) {
			fail(`demo account ${user.id}: could not disable (${String(error)})`);
		}
		accounts.push(user.id);
	}
	const ids = [...new Set([...accounts, ...leftovers])];

	for (const id of ids) {
		let clean = true;
		try {
			report.discussions += await store.deleteDiscussions(id);
		} catch (error) {
			clean = fail(`discussions of ${id}: ${String(error)}`);
		}
		for (const collection of DEMO_COLLECTIONS) {
			try {
				for (const entry of await store.listContentBy(collection, id)) {
					// Trashing an entry that is already in the trash fails; the
					// permanent delete is what counts.
					await runtime.handleContentDelete(collection, entry);
					const purged = await runtime.handleContentPermanentDelete(collection, entry);
					if (purged.success) report.content++;
					else clean = fail(`${collection}/${entry}: ${message(purged)}`);
				}
			} catch (error) {
				clean = fail(`${collection} of ${id}: ${String(error)}`);
			}
		}
		try {
			for (const mediaId of await store.listMediaBy(id)) {
				const result = await runtime.handleMediaDelete(mediaId);
				if (result.success) report.media++;
				else clean = fail(`media/${mediaId}: ${message(result)}`);
			}
		} catch (error) {
			clean = fail(`media of ${id}: ${String(error)}`);
		}
		try {
			const problem = await removeDemoAssignments(runtime, id);
			if (problem) clean = fail(problem);
		} catch (error) {
			clean = fail(`roles assignments of ${id}: ${String(error)}`);
		}
		if (accounts.includes(id)) {
			try {
				await store.deleteUser(id);
				report.users++;
			} catch (error) {
				clean = fail(`demo account ${id}: could not delete (${String(error)})`);
			}
		}
		if (clean) {
			try {
				await store.removeLeftover(id);
			} catch (error) {
				fail(`demo account ${id}: could not clear its record (${String(error)})`);
			}
		}
	}
	return report;
}
