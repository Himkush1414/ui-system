// The product's name and logo. The name has one home: `productName` in
// tauri.conf.json (Rust reads it in build.rs, install.ps1 and uninstall.ps1
// hold a copy that branding.test.mjs compares). Folders, registry keys and
// process names keep their old "UISystem" names: restore depends on them.
import { productName } from "../../src-tauri/tauri.conf.json";
import logo from "../../../assets/brand/logo.png?url";
import logoSmall from "../../../assets/brand/logo-small.svg?url";
import alive from "../../../assets/brand/logo-alive.webp?url";

export const APP_NAME: string = productName;
/** The logo for a place `px` wide, a tile of its own: the same on light and dark.
 *  Below 64 px it is the small drawing, without words: the picture would only blur. */
export const logoAt = (px: number): string => (px < 64 ? logoSmall : logo);
/** The logo with its dunes flowing (scripts/readme/living-logo.py makes it); the
 *  still one when less movement is wanted. */
export const livingLogo = (still: boolean): string => (still ? logo : alive);
/** Who made it: from `.maker` while the pages are built (vite.config.ts). */
export const MAKER: string = import.meta.env.VITE_MAKER;
