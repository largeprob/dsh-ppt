import { ASSETS } from "./assets.generated";

/** Dashboard artwork is inlined as data URLs so the panel never depends on an HTTP route. */
export const asset = (file: string): string => ASSETS[file] ?? "";

/** Cycles the eight reference thumbnails so real decks still get a cover. */
export const thumb = (index: number): string => asset(`thumb-${(index % 8) + 1}.jpg`);