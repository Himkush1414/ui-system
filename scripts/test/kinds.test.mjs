// Which filter a file, a copy or a text lands in.
import assert from "node:assert/strict";
import { ending, filtersFor, kindOfFile, kindOfText, kindsOfCard, passes } from "../../app/src/lib/kinds.ts";

const kinds = {
  photo: ["C:\\a\\Photo.JPG", "x.png", "/home/a.b/c.heic", "logo.svg", "two.dots.webp"],
  video: ["Clip.MP4", "D:\\my.folder\\film.mkv", "a.mov", "b.webm"],
  doc: ["Report.pdf", "notes.txt", "sheet.xlsx", "read.md", "slides.pptx", "main.rs", "index.ts"],
  other: ["song.mp3", "setup.exe", "all.zip", "noending", ".gitignore", "D:\\my.folder\\noending", ""],
};
for (const [k, all] of Object.entries(kinds)) for (const f of all) assert.equal(kindOfFile(f), k, f);
assert.equal(kindOfFile("Holiday.jpg", null, true), "other", "a folder that is called like a picture");
// Endings we do not know: what Windows says about them.
assert.equal(kindOfFile("a.jxl", "image/jxl"), "photo");
assert.equal(kindOfFile("a.xyz", "video/x-new"), "video");
assert.equal(kindOfFile("a.abc", "text/plain"), "doc");
assert.equal(kindOfFile("a.dotq", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"), "doc");
assert.equal(kindOfFile("a.mp3", "audio/mpeg"), "other");
assert.equal(kindOfFile("a.jpg", "text/plain"), "photo", "the ending comes first");
assert.equal(ending("a.b/c"), "");

assert.equal(kindOfText("Buy tea"), "text");
assert.equal(kindOfText(" https://example.org/a "), "link");
assert.equal(kindOfText("see https://example.org/a"), "text");

const card = (kind, files = []) => ({ kind, files });
assert.deepEqual(kindsOfCard(card("image")), ["photo"]);
assert.deepEqual(kindsOfCard(card("files", ["a.jpg", "b.mp4", "c.jpg"])), ["photo", "video"]);
const all = [card("text"), card("link"), card("image"), card("files", ["a.mp4"]), card("files", ["a.docx", "a.zip"])].map(kindsOfCard);
for (const k of all) assert.ok(passes("all", k), "everything is in All");
for (const [f, n] of [["photo", 1], ["video", 1], ["doc", 1], ["text", 1], ["link", 1], ["other", 1]]) assert.equal(all.filter((k) => passes(f, k)).length, n, f);
assert.deepEqual(filtersFor([]).map(([f]) => f), ["all", "photo", "video", "doc", "text"]);
assert.equal(filtersFor(all).length, 7);
console.log("kinds: files, texts and filters PASS");
