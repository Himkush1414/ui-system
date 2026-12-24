// Corners. One scale for everything with a fixed corner (in classes: soft-<n>),
// and one curve for all of them: the notch's (notch.rs `outline`), a superellipse
// of exponent 2.5 that begins 1.2 radii from the corner. Pure.
import type { CSSProperties } from "react";

/** The corners there are, in CSS px. A thing inside another has the next
 *  smaller one that leaves an even edge between the two. */
export const CORNERS = [2, 4, 6, 8, 10, 13, 16, 20, 24, 30, 36] as const;
/** How far along its side a corner begins, in radii. */
export const REACH = 1.2;
/** CSS writes the exponent as its power of two. */
export const CURVE = Math.log2(2.5);

const can = typeof CSS !== "undefined" && CSS.supports("corner-shape", "squircle");
/** The same corner for a size that is worked out, chosen in Settings, or a part
 *  of the thing itself ("24%"). */
export const soft = (r: number | string): CSSProperties => {
  const k = can ? REACH : 1;
  const borderRadius = typeof r === "number" ? r * k : `${parseFloat(r) * k}%`;
  return can ? ({ borderRadius, cornerShape: `superellipse(${CURVE.toFixed(4)})` } as CSSProperties) : { borderRadius };
};

/** The type sizes of the app (px at 100 %); from 30 up a display size of its own. */
export const TYPE = [9, 10.5, 11.5, 12.5, 13.5, 15, 17, 21, 24, 30];

/** Lines on whole pixels at a scaling: "1 px" and the thinnest there is (CSS
 *  px). Inside something zoomed by `k` they are that much smaller. */
export function hairlines(dpr: number, k = 1): { "--line": string; "--hair": string } {
  const one = 1 / Math.max(1, dpr) / k;
  return { "--line": `${+(Math.max(1, Math.floor(dpr)) * one).toFixed(4)}px`, "--hair": `${+one.toFixed(4)}px` };
}
