// storage.ts: typed access to the plugin's declared storage collections
// (emdash-plugin.jsonc `storage`). The host types storage as an open
// record, so this fails loudly if a declaration is ever missing.

import type { PluginContext } from "emdash/plugin";

export type Storage = PluginContext["storage"];
type Collection = NonNullable<Storage[string]>;

function collection(storage: Storage, name: "overrides" | "standings"): Collection {
	const c = storage[name];
	if (!c) throw new Error(`Plugin storage collection "${name}" is not declared.`);
	return c;
}

export const overridesStore = (storage: Storage): Collection => collection(storage, "overrides");
export const standingsStore = (storage: Storage): Collection => collection(storage, "standings");
