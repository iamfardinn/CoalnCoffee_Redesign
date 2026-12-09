import { Suspense } from "react";
import { OrderWaitingClient } from "@/components/customer/OrderWaitingClient";

async function OrderLoader({
  params,
}: {
  params: Promise<{ qrSlug: string; orderId: string }>;
}) {
  const { qrSlug, orderId } = await params;
  return <OrderWaitingClient qrSlug={qrSlug} orderId={orderId} />;
}

export default function OrderWaitingPage({
  params,
}: {
  params: Promise<{ qrSlug: string; orderId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-slate-400">
          Loading live order &amp; arcade...
        </div>
      }
    >
      <OrderLoader params={params} />
    </Suspense>
  );
}
