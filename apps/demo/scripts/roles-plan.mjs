// roles-plan.mjs: the requests that load config/roles.json into MatchSheet
// Roles, in order. Used by apply-roles.mjs (sent over HTTP) and by
// tests/roles.test.ts (replayed against the plugin's own routes and hooks).

/**
 * @typedef {{
 *   groups: Array<{ id: string, label: string, description?: string, write: string[], publish: string[] }>,
 *   demoAccount: { email: string, emdashRole: number, groups: string[] },
 * }} RolesConfig
 * @typedef {{ route: string, body: Record<string, unknown>, expect?: "allow" | "deny" }} RolesRequest
 */

/**
 * @param {RolesConfig} config
 * @param {string} demoUserId EmDash user id of the demo account
 * @returns {RolesRequest[]}
 */
export function rolesRequests(config, demoUserId) {
	return [
		...config.groups.map((group) => ({
			route: "groups/save",
			body: {
				id: group.id,
				label: group.label,
				description: group.description,
				write: group.write,
				publish: group.publish,
			},
		})),
		...config.demoAccount.groups.map((groupId) => ({
			route: "assignments/save",
			body: { userId: demoUserId, groupId },
		})),
		{ route: "check", body: { userId: demoUserId, collection: "pages", action: "save" }, expect: "deny" },
		{ route: "check", body: { userId: demoUserId, collection: "news", action: "save" }, expect: "allow" },
		{ route: "check", body: { userId: demoUserId, collection: "news", action: "publish" }, expect: "deny" },
	];
}
