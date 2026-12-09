"use client";

import Link from "next/link";
import { ChevronRight, Receipt } from "lucide-react";
import { formatTaka } from "@/lib/money";
import { useT } from "@/lib/i18n";
import { Sheet } from "./Sheet";
import { OrderProgress, orderStatusLine } from "./OrderProgress";

export interface GuestOrder {
  id: string;
  orderNumber: number;
  status: string;
  totalPoisha: number;
  itemCount: number;
  createdAt: string;
}

/** All of this phone's orders at the table, each with its progress. */
export function MyOrdersSheet({
  open,
  onClose,
  orders,
  qrSlug,
}: {
  open: boolean;
  onClose: () => void;
  orders: GuestOrder[];
  qrSlug: string;
}) {
  const t = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t("yourOrders")} Icon={Receipt}>
      {orders.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink/60">No orders yet. Add something from the menu!</p>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={`/t/${qrSlug}/order/${o.id}`}
                className="block p-4 rounded-2xl bg-[#fffaf1] border border-ink/10 hover:border-tomato transition-colors space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-ink">Order #{o.orderNumber}</div>
                    <div className="text-xs text-ink/60">
                      {o.itemCount} item{o.itemCount === 1 ? "" : "s"} · {formatTaka(o.totalPoisha)}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-tomato">
                    Track <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <OrderProgress status={o.status} />
                <p className="text-xs font-medium text-ink/70">{orderStatusLine(o.status)}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
