// cleanup.ts: the nightly reset's second half. After worker/reset.ts has put
// the content back to the seed, this removes what the demo account leaves
// behind: media it uploaded (files in R2 and library rows, through EmDash's
// own media handler), its MatchSheet Roles assignments, and the account
// itself. Deleting the account ends every demo session (EmDash treats a
// session whose user no longer exists as signed out) and removes any
// passkey or token attached to it. The next "Try the demo" creates the
// account again.
//
// Safety: only the user with DEMO_EMAIL is touched, and only while its role
// is Contributor or lower. An account at that address with a higher role is
// reported and left alone.

import { CONTRIBUTOR, type PluginRoutes, removeDemoAssignments } from "./core";

export interface VisitorStore {
	listDemoUsers(): Promise<Array<{ id: string; email: string; role: number }>>;
	listMediaBy(userId: string): Promise<string[]>;
	deleteUser(id: string): Promise<void>;
}

type HandlerResult = { success: boolean; error?: { message?: string } };

export interface CleanupRuntime extends PluginRoutes {
	handleMediaDelete(id: string): Promise<HandlerResult>;
}

export interface VisitorCleanupReport {
	users: number;
	media: number;
	errors: string[];
}

export async function removeDemoVisitors(store: VisitorStore, runtime: CleanupRuntime): Promise<VisitorCleanupReport> {
	const report: VisitorCleanupReport = { users: 0, media: 0, errors: [] };
	let users: Array<{ id: string; email: string; role: number }> = [];
	try {
		users = await store.listDemoUsers();
	} catch (error) {
		report.errors.push(`demo account: could not list (${String(error)})`);
		return report;
	}
	for (const user of users) {
		if (user.role > CONTRIBUTOR) {
			report.errors.push(`demo account ${user.id} has role ${user.role}; left alone`);
			continue;
		}
		let mediaFailed = false;
		try {
			for (const mediaId of await store.listMediaBy(user.id)) {
				const result = await runtime.handleMediaDelete(mediaId);
				if (result.success) report.media++;
				else {
					mediaFailed = true;
					report.errors.push(`media/${mediaId}: ${result.error?.message ?? "failed without a message"}`);
				}
			}
		} catch (error) {
			mediaFailed = true;
			report.errors.push(`media of ${user.id}: ${String(error)}`);
		}
		try {
			const problem = await removeDemoAssignments(runtime, user.id);
			if (problem) report.errors.push(problem);
		} catch (error) {
			report.errors.push(`roles assignments of ${user.id}: ${String(error)}`);
		}
		// Keep the account if some of its uploads could not be removed, so
		// the next reset can find them by author and try again. Its sessions
		// still end at their four-hour limit.
		if (mediaFailed) continue;
		try {
			await store.deleteUser(user.id);
			report.users++;
		} catch (error) {
			report.errors.push(`demo account ${user.id}: could not delete (${String(error)})`);
		}
	}
	return report;
}
