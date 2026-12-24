// The see-through materials: text reads over the worst there can be behind them.
import assert from "node:assert/strict";
import { amount, glassOf, groundOf, isGlass, LEAST, materialOf, TINTS } from "../../app/src/lib/material.ts";
import { contrast, mix } from "../../app/src/lib/colour.ts";

const [WHITE, BLACK] = [[255, 255, 255], [0, 0, 0]];
let n = 0;
for (const id of ["frost", "fog"])
  for (const light of [false, true])
    for (const hue of [...TINTS.map((t) => t.id), "#ffffff", "#000000", "#ffff00", "#00ff00", "nonsense"])
      for (const haze of [0, 0.2, 0.5, 1, 7, -3]) {
        const [ink, other] = light ? [BLACK, WHITE] : [WHITE, BLACK];
        assert.ok(contrast(groundOf(hue, light), ink) >= 7, `${hue}: no room for text`);
        const open = materialOf(id, { open: true, light, hue, haze });
        const shut = materialOf(id, { open: false, light, hue, haze });
        for (const m of [open, shut]) assert.ok(m.alpha > 0 && m.alpha <= 1 && m.halo >= 0 && m.halo <= 1);
        // Over white, black and any grey between.
        for (let v = 0; v <= 255; v += 15) {
          const behind = [v, v, v];
          assert.ok(contrast(mix(behind, open.tint, open.alpha), ink) >= LEAST - 0.02, `${id} ${hue} ${haze} open over ${v}`);
          const rim = mix(mix(behind, shut.tint, shut.alpha), other, shut.halo);
          assert.ok(contrast(rim, ink) >= LEAST - 0.02, `${id} ${hue} ${haze} closed over ${v}`);
          n++;
        }
        assert.ok(contrast(shut.under, ink) >= LEAST - 0.02);
        assert.ok(shut.alpha <= open.alpha, "closed is the clearer one");
      }
assert.ok(materialOf("frost", { open: false, light: false, hue: "", haze: 0 }).alpha <= 0.1, "Frosted is nearly nothing");
assert.equal(amount(BLACK, BLACK, WHITE), 0);
assert.equal(amount(WHITE, WHITE, WHITE), 1);
assert.ok(isGlass("glass") && isGlass("frost") && !isGlass("aurora") && glassOf("glass") === null);
console.log(`material: ${n} grounds behind the glass PASS`);
