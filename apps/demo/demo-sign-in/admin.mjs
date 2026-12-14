// Login page button for the demo's auth provider (AuthProviderAdminExports
// `LoginButton`). EmDash renders it in the "Or continue with" section of
// /_emdash/admin/login. It links to /try-the-demo, a public page, because the
// admin's Content Security Policy does not allow Turnstile's script there.
// Plain createElement rather than JSX, so this file needs no build step of
// its own.
import { createElement } from "react";

export function LoginButton() {
	return createElement(
		"a",
		{
			href: "/try-the-demo",
			className:
				"inline-flex w-full items-center justify-center gap-2 rounded-lg border border-kumo-line px-4 py-2 text-sm font-medium",
		},
		createElement("span", { "aria-hidden": "true" }, "▶"),
		createElement("span", null, "Try the demo"),
	);
}
