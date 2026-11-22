/// <reference types="astro/client" />

interface ImportMetaEnv {
	/** Public URL of the Cloudflare AI Search instance behind "Ask the docs". Optional. */
	readonly PUBLIC_AI_SEARCH_URL?: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
