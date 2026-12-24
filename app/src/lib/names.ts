// Every working name that people see and that may change, in one place: rename
// here and nowhere else (docs/STORE-READINESS.md: these need a trademark and
// Store review before any public release). The app's own name is in brand.ts.
export const NAMES = {
  /** The notch type shaped like a camera cut-out. */
  macNotch: "Mac Notch",
  /** The short, very wide notch with a row of buttons and four small faces. */
  fullNotch: "Full Notch",
  /** The notch that hangs like a drop around an orb. */
  dropNotch: "Drop",
  /** The notch cut from clear glass, in three facets. */
  prismNotch: "Prism",
  /** The floating dock with its own widgets. */
  macDock: "Mac x Window Dock",
  /** The floating dock with everything, and settings of its own. */
  proDock: "Pro Dock",
  /** The dock of two glass halves around an orb. */
  auraDock: "Aura Dock",
  /** The top bar with open apps at the left and things to drag at the right. */
  macBar: "Mac x Window Bar",
} as const;
