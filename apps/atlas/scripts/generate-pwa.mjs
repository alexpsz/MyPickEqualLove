import { generatePwa } from "./atlas-pwa.mjs";
import { fileURLToPath } from "node:url";
generatePwa(fileURLToPath(new URL("../out/", import.meta.url)));
