// A type of notch that comes with a material brings it when it is chosen, while
// nobody chose one themselves (notch.ts `dressed`).
import { dressed, type NotchStyle } from "./notch";
import { setOverride, type Settings } from "./settings";

export function wear(n: Settings["notch"], style: NotchStyle): void {
  const paint = dressed(n.paint, n.style, style);
  if (paint) void setOverride(["notch", "paint"], paint);
}
