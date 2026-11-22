// Write or check apps/demo/seed/seed.json. See demo-seed.mjs.
import { fileURLToPath } from "node:url";

import { writeSeed } from "../../../templates/club/scripts/write-seed.mjs";
import { demoSeed } from "./demo-seed.mjs";

const path = fileURLToPath(new URL("../seed/seed.json", import.meta.url));
const ok = writeSeed(demoSeed(), path, process.argv.includes("--check"));
process.exit(ok ? 0 : 1);
