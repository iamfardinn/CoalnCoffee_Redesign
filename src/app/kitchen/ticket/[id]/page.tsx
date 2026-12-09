import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireStaffPage } from "@/lib/staffAuth";
import { dhakaClock } from "@/lib/time";
import { AutoPrint } from "./AutoPrint";

export const metadata: Metadata = { title: "Kitchen ticket" };

/**
 * One kitchen order ticket (KOT), laid out for an 80 mm thermal printer.
 * The kitchen display prints it through a hidden frame with ?print=1.
 */
type TicketProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function Ticket({ params, searchParams }: TicketProps) {
  const staff = await requireStaffPage("kitchen");
  const { id } = await params;
  const { print } = await searchParams;

  const order = await prisma.order.findFirst({
    where: { id, restaurantId: staff.restaurantId, confirmedAt: { not: null } },
    include: { items: true, table: { select: { tableNumber: true, zone: true } }, restaurant: { select: { name: true } } },
  });
  if (!order) notFound();

  // Group by station so each cook finds their part fast
  const byStation = new Map<string, typeof order.items>();
  for (const item of order.items) byStation.set(item.station, [...(byStation.get(item.station) ?? []), item]);

  return (
    <div className="kot">
      <style>{`
        @page { size: 80mm auto; margin: 3mm; }
        html, body { background: #fff !important; color: #000 !important; }
        .kot { width: 74mm; margin: 0 auto; font-family: "Courier New", ui-monospace, monospace; font-size: 12px; line-height: 1.35; color: #000; background: #fff; padding: 2mm 0; }
        .kot h1 { font-size: 15px; text-align: center; margin: 0 0 1mm; }
        .kot .big { font-size: 26px; font-weight: 700; text-align: center; margin: 1mm 0; }
        .kot .row { display: flex; justify-content: space-between; gap: 2mm; }
        .kot hr { border: 0; border-top: 1px dashed #000; margin: 2mm 0; }
        .kot .station { font-weight: 700; text-transform: uppercase; margin-top: 1.5mm; }
        .kot .item { display: flex; gap: 2mm; font-size: 14px; }
        .kot .qty { font-weight: 700; min-width: 8mm; }
        .kot .note { border: 1px solid #000; padding: 1.5mm; margin-top: 2mm; font-weight: 700; }
        @media screen { body { padding: 16px 0; } }
      `}</style>
      <h1>{order.restaurant.name} · KITCHEN</h1>
      <div className="big">#{order.orderNumber}</div>
      <div className="row">
        <strong>Table {order.table.tableNumber}</strong>
        <span>{order.table.zone}</span>
      </div>
      <div className="row">
        <span>Confirmed {order.confirmedAt ? dhakaClock(order.confirmedAt) : "-"}</span>
        <span>Target {order.estimatedMinutes} min</span>
      </div>
      <hr />
      {Array.from(byStation.entries()).map(([station, items]) => (
        <div key={station}>
          <div className="station">{station.replace("_", " ")}</div>
          {items.map((item) => (
            <div key={item.id} className="item">
              <span className="qty">{item.quantity}x</span>
              <span>{item.itemName}</span>
            </div>
          ))}
        </div>
      ))}
      {order.notes && <div className="note">NOTE: {order.notes}</div>}
      <hr />
      <div className="row">
        <span>{order.guestAlias ?? "Guest"}</span>
        <span>{order.status}</span>
      </div>
      {print === "1" && <AutoPrint />}
    </div>
  );
}

export default function KitchenTicketPage(props: TicketProps) {
  return (
    <Suspense fallback={null}>
      <Ticket {...props} />
    </Suspense>
  );
}
