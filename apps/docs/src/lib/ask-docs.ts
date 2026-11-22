// Reads the "Ask the docs" endpoint from the environment. Returns undefined
// (panel hidden) unless the value is an absolute https URL.

export function askDocsUrl(raw: string | undefined): string | undefined {
	const value = raw?.trim();
	if (!value) return undefined;
	try {
		const url = new URL(value);
		if (url.protocol !== "https:") return undefined;
		return url.toString();
	} catch {
		return undefined;
	}
}
