/// <reference types="vite/client" />

/** The settings found in a page's source while building (settings-index.ts). */
declare module "*?index" {
  const hits: import("./lib/searchIndex").Hit[];
  export default hits;
}
