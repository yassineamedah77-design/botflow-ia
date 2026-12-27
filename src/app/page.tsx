import { EmployesLanding, employesMetadata } from "@/components/employes/landing";

export const metadata = employesMetadata("fr");

export default function Page() {
  return <EmployesLanding locale="fr" />;
}
