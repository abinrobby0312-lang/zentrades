import Link from "next/link";
import { contacts, companyById } from "@/lib/data";
import { Card, PageHeader, StageBadge, btnPrimary } from "@/components/ui";

export default function Contacts() {
  return (
    <div>
      <PageHeader title="Contacts" subtitle={`${contacts.length} records`} action={<button className={btnPrimary}>Create contact</button>} />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-canvas text-left text-xs uppercase tracking-wide text-muted">
              <tr><th className="px-4 py-2">Name</th><th className="px-4 py-2">Title</th><th className="px-4 py-2">Company</th><th className="px-4 py-2">Phone</th><th className="px-4 py-2">Stage</th><th className="px-4 py-2">Decision maker</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {contacts.map((p) => {
                const c = companyById(p.companyId);
                return (
                  <tr key={p.id} className="hover:bg-canvas">
                    <td className="px-4 py-2.5 font-medium text-steel">{p.name}</td>
                    <td className="px-4 py-2.5">{p.title}</td>
                    <td className="px-4 py-2.5"><Link href={`/companies/${c.id}`} className="hover:text-brand">{c.name}</Link></td>
                    <td className="px-4 py-2.5 text-muted">{p.phone}</td>
                    <td className="px-4 py-2.5"><StageBadge stage={c.stage} /></td>
                    <td className="px-4 py-2.5">{p.decisionMaker ? "Yes" : "No"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
