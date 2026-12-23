// The product's name and logo. The name has one home: `productName` in
// tauri.conf.json (Rust reads it in build.rs, install.ps1 and uninstall.ps1
// hold a copy that branding.test.mjs compares). Folders, registry keys and
// process names keep their old "UISystem" names: restore depends on them.
import { productName } from "../../src-tauri/tauri.conf.json";
import logo from "../../../assets/brand/logo.png?url";
import logoSmall from "../../../assets/brand/logo-small.svg?url";

export const APP_NAME: string = productName;
/** The logo, a tile of its own: the same on light and dark. From 50 px up. */
export const LOGO: string = logo;
/** Its small drawing, without words: below that they would only blur. */
export const LOGO_SMALL: string = logoSmall;
/** Who made it: from `.maker` while the pages are built (vite.config.ts). */
export const MAKER: string = import.meta.env.VITE_MAKER;
