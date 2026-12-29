import { COPY } from "@/lib/employes-copy";
import { employesOgImage } from "@/lib/og-employes";

export const alt = COPY.pt.meta.ogAlt;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return employesOgImage("pt");
}
