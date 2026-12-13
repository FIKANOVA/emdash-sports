// Test stand-in for `emdash/page`: the layout passes the result straight to
// the (stubbed) EmDashHead, so a plain object is enough.
export function createPublicPageContext(input: Record<string, unknown>): Record<string, unknown> {
	return { ...input };
}
