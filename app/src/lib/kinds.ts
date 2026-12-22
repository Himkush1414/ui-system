// What a file, a copy or a typed text is, for the filters of the clipboard and
// the shelf. By its ending first, then by the type Windows has for that ending
// (kept.rs). Pure (scripts/test/kinds.test.mjs).

export type Kind = "photo" | "video" | "doc" | "text" | "link" | "other";
export type Filter = "all" | Kind;

const ENDINGS: Record<"photo" | "video" | "doc", string> = {
  photo: "jpg jpeg jpe jfif png gif bmp dib webp avif heic heif hif tif tiff svg ico psd raw dng cr2 cr3 nef arw orf rw2 raf",
  video: "mp4 m4v mov mkv avi webm wmv mpg mpeg m2ts mts 3gp 3g2 flv ogv vob",
  doc: "txt md markdown rtf pdf doc docx docm dot dotx odt ods odp odg xls xlsx xlsm xlsb xlt xltx csv tsv ppt pptx pptm pps ppsx key pages numbers epub mobi xps oxps tex log json xml yaml yml toml ini cfg conf html htm css scss js jsx mjs ts tsx py rs c h cpp hpp cs java kt go rb php sh ps1 bat cmd sql srt vtt ics vcf eml msg one",
};
const BY_ENDING = new Map(Object.entries(ENDINGS).flatMap(([k, all]) => all.split(" ").map((e) => [e, k as Kind] as const)));

/** "C:\a\Photo.JPG" -> "jpg"; "" without one (".gitignore" has none). */
export function ending(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).trim().toLowerCase() : "";
}

export function kindOfFile(path: string, type?: string | null, folder?: boolean): Kind {
  if (folder) return "other";
  const known = BY_ENDING.get(ending(path));
  if (known) return known;
  const t = (type ?? "").toLowerCase();
  if (t.startsWith("image/")) return "photo";
  if (t.startsWith("video/")) return "video";
  if (t.startsWith("text/") || /^application\/(pdf|rtf|json|xml|msword|vnd\.(ms-(excel|powerpoint|word)|openxmlformats|oasis\.opendocument))/.test(t)) return "doc";
  return "other";
}

/** Typed or pasted: a web address alone is a link, the rest is text. */
export const kindOfText = (t: string): Kind => (/^https?:\/\/\S{3,2040}$/i.test(t.trim()) ? "link" : "text");

/** Everything one clipboard card is: several files may be of several kinds. */
export function kindsOfCard(c: { kind: "text" | "link" | "image" | "files"; files: string[] }): Kind[] {
  if (c.kind === "image") return ["photo"];
  if (c.kind === "files") return [...new Set(c.files.map((f) => kindOfFile(f)))];
  return [c.kind];
}

const NAMES: [Filter, string][] = [["all", "All"], ["photo", "Photos"], ["video", "Videos"], ["doc", "Docs"], ["text", "Text"], ["link", "Links"], ["other", "Other"]];
/** The filters to show: the last two only when there is something in them. */
export const filtersFor = (kinds: Kind[][]): [Filter, string][] => NAMES.filter(([f]) => (f !== "link" && f !== "other") || kinds.some((k) => k.includes(f)));
export const passes = (f: Filter, kinds: Kind[]) => f === "all" || kinds.includes(f);
