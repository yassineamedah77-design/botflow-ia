import { EmployesLanding, employesMetadata } from "@/components/employes/landing";

export const metadata = employesMetadata("en");

export default function Page() {
  return <EmployesLanding locale="en" />;
}
