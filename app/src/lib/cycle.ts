// Which window a click on a browser profile's dock-menu row brings forward:
// the first (most recent) one, or, when one of that profile's windows is
// already in front, the next one in a fixed order (by handle), so repeated
// clicks visit every window and come back round.
export function cycleTarget(hwnds: number[], fg: number | null): number | undefined {
  if (!hwnds.length) return undefined;
  const order = [...hwnds].sort((x, y) => x - y);
  const at = fg == null ? -1 : order.indexOf(fg);
  return at < 0 ? hwnds[0] : order[(at + 1) % order.length];
}
