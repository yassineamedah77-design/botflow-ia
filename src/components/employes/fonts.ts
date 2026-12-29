import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";

/** « latin » couvre le français, le portugais et l'anglais : un seul fichier préchargé par police. Geist porte toute la landing ; Geist Mono sert aux boutons, Instrument Serif aux seuls mots mis en lumière. */
export const sans = Geist({ subsets: ["latin"], variable: "--em-sans", display: "swap" });
export const mono = Geist_Mono({ subsets: ["latin"], variable: "--em-mono", display: "swap" });
export const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: "italic", variable: "--em-serif", display: "swap" });
