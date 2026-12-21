// Two flavours of one app. Direct: our installer and update check. Store: from
// the Microsoft Store, which installs, updates and removes it. Chosen when the
// page is built, so texts and links of one never end up in the other.
export const STORE = import.meta.env.VITE_FLAVOUR === "store";
