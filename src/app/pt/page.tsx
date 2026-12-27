import { EmployesLanding, employesMetadata } from "@/components/employes/landing";

export const metadata = employesMetadata("pt");

export default function Page() {
  return <EmployesLanding locale="pt" />;
}
