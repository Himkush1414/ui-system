// How many screen pixels a CSS pixel is where something is drawn: Windows'
// scaling, and the zoom of the part of the page it is in (lib/crisp.ts).
import { createContext, useContext, type ReactNode } from "react";

const Zoom = createContext(1);
export const Zoomed = ({ by, children }: { by: number; children: ReactNode }) => <Zoom.Provider value={by}>{children}</Zoom.Provider>;
export const usePx = () => (typeof devicePixelRatio === "number" ? devicePixelRatio : 1) * useContext(Zoom);
