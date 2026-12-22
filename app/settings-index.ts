// The index behind the Settings search, made while the pages are built: rows
// and sections of the flavour being built, instead of the pages' own source
// text, which would carry the other flavour's words and switches along.
//
//   import hits from "../views/Settings.tsx?index";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { buildIndex, forFlavour } from "./src/lib/searchIndex.ts";

const MARK = "\0settings-index:";

export function settingsIndexPlugin(store: boolean) {
  return {
    name: "settings-index",
    enforce: "pre" as const,
    resolveId(id: string, importer?: string) {
      if (id.endsWith("?index") && importer) return MARK + resolve(dirname(importer), id.slice(0, -"?index".length));
    },
    load(this: { addWatchFile?: (f: string) => void }, id: string) {
      if (!id.startsWith(MARK)) return;
      const file = id.slice(MARK.length);
      this.addWatchFile?.(file);
      return `export default ${JSON.stringify(buildIndex(forFlavour(readFileSync(file, "utf8"), store)))};`;
    },
  };
}
