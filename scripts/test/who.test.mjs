// Browser windows and their profiles (app/src/lib/who.ts), all made up.
//   node scripts/test/who.test.mjs
import assert from "node:assert/strict";
import { badgeOf, profileInTitle, shortName, windowName, matched, telling } from "../../app/src/lib/who.ts";

const p = (id, name) => ({ id, name, picture: null });
const joe = p("Default", "Joe"), work = p("Profile 1", "Work"), two = p("Profile 2", "Joe");
const known = [joe, work];

// The name the browser adds, before or after its own.
assert.equal(profileInTitle("Weather - Google Chrome - Joe", known), joe);
assert.equal(profileInTitle("Weather - work - Microsoft Edge", known), work);
assert.equal(profileInTitle("News \u2014 Work", known), work);
// A page about somebody is not that somebody's window.
assert.equal(profileInTitle("Joe - The long story - Google Chrome", known), null);
assert.equal(profileInTitle("Joe", known), null);
assert.equal(profileInTitle("Weather - Google Chrome", known), null);
assert.equal(profileInTitle("Weather - Google Chrome - Anna", known), null);
// Two of one name cannot be told apart: then nobody.
assert.equal(profileInTitle("Weather - Google Chrome - Joe", [...known, two]), null);
assert.equal(profileInTitle("Weather - Google Chrome - Joe", [joe, joe]), joe);

assert.equal(windowName("Weather - Google Chrome", "Google Chrome"), "Weather");
assert.equal(windowName("Weather - Google Chrome - Joe", "Google Chrome", "Joe"), "Weather");
assert.equal(windowName("Weather - Joe - Browser", "Browser", "Joe"), "Weather");
assert.equal(windowName("A - B - Browser", "Browser"), "A - B");
assert.equal(windowName("Browser", "Browser", "Joe"), "Browser");
assert.equal(windowName("", "Browser"), "Browser");

assert.equal(shortName("Joe (joe@example.com)"), "Joe");
assert.equal(shortName(""), "Profile");
const b = badgeOf(joe);
assert.deepEqual(b, badgeOf(p("Default", "Joe")));
assert.equal(b.letter, "J");
assert.notEqual(b.color, badgeOf(two).color, "the same name in two profiles: two colours");
assert.equal(badgeOf(p("x", "\u{1F600} fun")).letter, "\u{1F600}");
// What each window tells, one browser at a time.
const at = (title) => ({ title });
const pic = { ...joe, picture: "a.png", named: true };
const lone = { id: "Default", name: "Default profile", picture: null, named: false };
const web = { id: joe.id, name: "Default profile", picture: null, named: false };
assert.ok(telling(pic) && telling({ ...lone, picture: "a.png" }) && !telling(lone) && telling(joe));
assert.deepEqual(matched([at("x")], [pic]), [{ who: pic, by: "window", why: "" }]);
assert.deepEqual(matched([at("x")], [lone]), [{ who: lone, by: "", why: "one" }], "one profile, no name: nothing to show");
assert.deepEqual(matched([at("App"), at("x")], [web, pic])[0], { who: pic, by: "sibling", why: "" }, "a web app's window is its profile's");
assert.deepEqual(matched([at("x"), at("News - Google Chrome - Joe"), at("News - Google Chrome")], [pic, { miss: "silent" }, { miss: "silent" }]).map((f) => [f.by, f.why]), [["window", ""], ["title", ""], ["", "silent"]]);
assert.deepEqual(matched([at("x")], [{ miss: "closed" }])[0].why, "closed");
assert.deepEqual(matched([at("x")], [null])[0].why, "silent");
console.log("who: PASS");
