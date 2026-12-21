// Free and Pro (docs/MONETIZATION.md): the only place that decides. Nothing is
// sold yet, so everything is allowed. Safety, privacy and accessibility never
// get a name here.
export const PRO = ["notch.backgrounds", "notch.gradients", "notch.clipboard50", "dock.styles", "wallpaper.more", "wallpaper.perMonitor", "looks.profiles", "voice"] as const;
export type ProFeature = (typeof PRO)[number];

export type Licence = { pro: boolean; trialUntil?: number };

/** Selling has not begun: everybody has everything. */
export const SELLING = false;

export function allowed(feature: ProFeature, licence: Licence, now: number, selling: boolean = SELLING): boolean {
  if (!selling || !PRO.includes(feature)) return true;
  return licence.pro || (licence.trialUntil ?? 0) > now;
}
