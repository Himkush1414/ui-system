// The product's name and logo. The name has one home: `productName` in
// tauri.conf.json (Rust reads it in build.rs, install.ps1 and uninstall.ps1
// hold a copy that branding.test.mjs compares). Folders, registry keys and
// process names keep their old "UISystem" names: restore depends on them.
import { productName } from "../../src-tauri/tauri.conf.json";
import logoLight from "../../../assets/brand/logo.png?url";
import logoDark from "../../../assets/brand/logo-dark.png?url";
import logoTile from "../../../assets/brand/logo-tile.png?url";

export const APP_NAME: string = productName;
/** Who made it: from `.maker` while the pages are built (vite.config.ts). */
export const MAKER: string = import.meta.env.VITE_MAKER;
/** The mark without a background; the second one has its darkest blues lifted for dark surfaces. */
export const logoFor = (dark: boolean): string => (dark ? logoDark : logoLight);
/** The mark on its dark tile: the dock and the menus, between other app icons. */
export const LOGO_TILE: string = logoTile;
