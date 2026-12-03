import { notFound } from "next/navigation";
import { companies } from "@/lib/data";
import CompanyRecord from "@/components/CompanyRecord";

export function generateStaticParams() {
  return companies.map((c) => ({ id: c.id }));
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!companies.find((c) => c.id === id)) notFound();
  return <CompanyRecord id={id} />;
}
