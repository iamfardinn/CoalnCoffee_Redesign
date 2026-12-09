import { Suspense } from "react";
import { TableExperienceClient } from "@/components/customer/TableExperienceClient";

async function TableLoader({ params }: { params: Promise<{ qrSlug: string }> }) {
  const { qrSlug } = await params;
  return <TableExperienceClient qrSlug={qrSlug} />;
}

export default function TablePage({ params }: { params: Promise<{ qrSlug: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-svh bg-ink flex items-center justify-center text-sm text-cream/70">
          Opening your table…
        </div>
      }
    >
      <TableLoader params={params} />
    </Suspense>
  );
}
