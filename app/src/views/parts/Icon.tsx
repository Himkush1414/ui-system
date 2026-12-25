// One icon of the set (docs/ICONS.md): on a 24 px grid, in the colour of the
// text around it. `fill` is the active form.
import { createElement, useId, type ReactNode } from "react";
import { whole } from "../../lib/crisp";
import { usePx } from "./Crisp";
import { SHAPES, type IconName, type Shape } from "../../lib/iconShapes";

export type { IconName };

/** Masks have names; two of the same icon must not share one. */
const draw = (shapes: Shape[], own: string): ReactNode[] =>
  shapes.map(([tag, attrs, children], i) => {
    const a: Record<string, string | number> = { ...attrs, key: i };
    if (attrs.id) a.id = attrs.id + own;
    if (attrs.mask) a.mask = attrs.mask.replace(")", `${own})`);
    return createElement(tag, a, ...(children ? draw(children, own) : []));
  });

export function Icon({ name, size = 20, fill = false, className = "" }: { name: IconName; size?: number; fill?: boolean; className?: string }) {
  const own = useId().replace(/[^\w-]/g, "");
  const edge = whole(size, usePx());
  return (
    <svg width={edge} height={edge} viewBox="0 0 24 24" fill="currentColor" aria-hidden className={`block shrink-0 ${className}`}>
      {draw((fill && SHAPES[`${name}-fill`]) || SHAPES[name], own)}
    </svg>
  );
}
