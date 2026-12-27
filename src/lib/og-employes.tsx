import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { COPY, plain } from "./employes-copy";
import type { Locale } from "./employes-types";

export const ogSize = { width: 1200, height: 630 };

/** Image de partage de la landing, une par langue : reprend le titre et la phrase du haut de page. */
export async function employesOgImage(locale: Locale) {
  const sofia = await readFile(join(process.cwd(), "public/sofia/sofia-partage.png"), "base64");
  const { lead } = COPY[locale].hero;
  const title = plain(COPY[locale].hero.title);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background:
            "radial-gradient(circle at 88% 78%, rgba(255,138,92,1), rgba(255,77,110,0.55) 24%, rgba(255,77,110,0) 48%), radial-gradient(circle at 0% 0%, rgba(24,58,140,0.6), rgba(24,58,140,0) 40%), #000000",
          color: "#F4F4F8",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 830, padding: "64px 0 64px 72px" }}>
          <div style={{ display: "flex", fontSize: 36, fontWeight: 700 }}>BotFlow IA</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
            <div style={{ display: "flex", fontSize: title.length > 66 ? 54 : 62, fontWeight: 500, lineHeight: 1.06, letterSpacing: "-0.03em" }}>{title}</div>
            <div style={{ display: "flex", fontSize: 27, lineHeight: 1.35, color: "#C6C6D0" }}>{lead}</div>
          </div>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 600, color: "#FF4D8D" }}>botflow-ia.fr</div>
        </div>
        <img src={`data:image/png;base64,${sofia}`} alt="" width={279} height={842} style={{ position: "absolute", right: 60, top: 40 }} />
      </div>
    ),
    { ...ogSize },
  );
}
