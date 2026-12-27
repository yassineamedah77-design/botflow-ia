import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { Analytics } from "@/components/site/Analytics";
import { Clarity } from "@/components/site/Clarity";

// Sans préchargement : la landing et les pages de fond chargent leurs propres polices (components/employes/fonts.ts).
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  preload: false,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin"],
  preload: false,
});

const TITLE = "BotFlow IA : employés IA pour les entreprises";
const DESCRIPTION =
  "Sofia, employée IA, répond à vos clients sur Instagram, WhatsApp et votre site, jour et nuit, réserve les rendez-vous dans votre agenda et relance ceux qui hésitent.";

// Valeurs par défaut. Pas de canonique ici : une page qui oublierait le sien se déclarerait copie de l'accueil.
export const metadata: Metadata = {
  title: { default: TITLE, template: "%s | BotFlow IA" },
  description: DESCRIPTION,
  metadataBase: new URL("https://www.botflow-ia.fr"),
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: "BotFlow IA", locale: "fr_FR", type: "website" },
  // Titre, texte et image de la carte X viennent de l'openGraph de chaque page.
  twitter: { card: "summary_large_image" },
  robots: { index: true, follow: true },
  verification: process.env.NEXT_PUBLIC_GSC_VERIFICATION
    ? { google: process.env.NEXT_PUBLIC_GSC_VERIFICATION }
    : undefined,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html suppressHydrationWarning
      lang="fr"
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--fg)]">
        {children}
        <Analytics />
        <Clarity />
      </body>
    </html>
  );
}
