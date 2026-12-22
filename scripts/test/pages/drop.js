// Runs inside the demo notch, with an empty shelf. The whole way of a drag, as
// Rust tells it: near the notch, over it, let go; then what each filter shows.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const text = () => doc.body.innerText;
const isOpen = () => !!doc.querySelector('[role="tablist"][aria-label="Notch pages"]');
const area = () => bench.calls.filter(([c]) => c === "drop_area").at(-1)?.[1].rect;
check("closed at first", !isOpen());
const [, top, w, h] = area() ?? [];
check("the drop target covers the whole open notch from the start", top === 0 && w >= 500 && h >= 250);
bench.calls.length = 0;
bench.emit("edge-hit", "notch-drag");
await pause(350);
check("it opens by itself on the drop zone", isOpen() && /Drop here/.test(text()));
check("the target is not taken away meanwhile", !bench.calls.some(([c, a]) => c === "drop_area" && !a.rect));
check("choose, paste and add text are there", ["Choose files", "Paste", "Add text"].every((t) => text().includes(t)));
bench.emit("drop-over", true);
await pause(80);
const files = ["Lake.jpg", "Trip.MP4", "Plan.docx", "Archive.zip"].map((n) => `C:\\Test\\${n}`);
bench.emit("drop-over", false);
bench.emit("drop-got", { files, text: null });
await pause(200);
bench.emit("drop-got", { files: [], text: "A dropped line of words" });
await pause(300);
const cards = { "Lake.jpg": "Photos", "Trip.MP4": "Videos", "Plan.docx": "Docs", "A dropped line of words": "Text", "Archive.zip": "Other" };
const filter = async (label) => {
  const b = [...doc.querySelectorAll("button")].find((x) => x.textContent.trim().replace(/\d+$/, "").trim() === label);
  if (!b) return void bad.push(`no filter ${label}`);
  b.click();
  await pause(80);
};
for (const label of ["All", "Photos", "Videos", "Docs", "Text", "Other"]) {
  await filter(label);
  for (const [name, home] of Object.entries(cards)) check(`${name} under ${label}`, text().includes(name) === (label === "All" || label === home));
}
await filter("All");
// The same file again is still one card.
bench.emit("drop-got", { files: [files[0]], text: null });
await pause(200);
check("the same file twice is one card", text().split("Lake.jpg").length === 2);
return { bad };
