import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatMoney, formatDate } from "@/lib/format";

interface SearchParams {
  page?: string;
  from?: string;
  to?: string;
}

export default async function BillsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const resolvedParams = await searchParams;
  const page = parseInt(resolvedParams.page || "1", 10);
  const from = resolvedParams.from;
  const to = resolvedParams.to;

  const where: Record<string, unknown> = {};
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt = { ...where.createdAt, gte: new Date(from) };
    if (to) where.createdAt = { ...where.createdAt, lte: new Date(to) };
  }

  const cursor = resolvedParams.page && page > 1 ? { createdAt: new Date(resolvedParams.page), id: resolvedParams.page } : undefined;

  const bills = await prisma.bill.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 21,
    cursor: cursor ? { createdAt_id: cursor } : undefined,
    include: { items: true, customer: true },
  });

  const hasNextPage = bills.length > 20;
  const displayBills = hasNextPage ? bills.slice(0, 20) : bills;
  const nextCursor = hasNextPage ? bills[19] : null;

  const buildUrl = (pageNum: number, cursorData?: { createdAt: Date; id: string }) => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (pageNum > 1 && cursorData) {
      params.set("page", cursorData.createdAt.toISOString());
      params.set("cursorId", cursorData.id);
    }
    return `/bills?${params.toString()}`;
  };

  const prevPage = page > 1 ? page - 1 : null;
  const nextPage = hasNextPage ? page + 1 : null;

  return (
    <div>
      <h1 className="font-heading text-2xl mb-6">Bill history</h1>

      <form className="mb-6 flex flex-wrap gap-4 items-end" method="GET">
        <div>
          <label htmlFor="from" className="block text-sm text-[var(--color-ink-muted)] mb-1">
            From
          </label>
          <input
            type="date"
            id="from"
            name="from"
            value={from || ""}
            className="border border-[var(--color-border)] rounded px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="to" className="block text-sm text-[var(--color-ink-muted)] mb-1">
            To
          </label>
          <input
            type="date"
            id="to"
            name="to"
            value={to || ""}
            className="border border-[var(--color-border)] rounded px-3 py-2 text-sm"
          />
        </div>
        <button type="submit" className="bg-[var(--color-primary)] text-white px-4 py-2 rounded text-sm hover:opacity-90">
          Filter
        </button>
        {(from || to) && (
          <a
            href="/bills"
            className="text-sm text-[var(--color-primary)] hover:underline"
          >
            Clear
          </a>
        )}
      </form>

      {displayBills.length === 0 ? (
        <p className="text-sm text-[var(--color-ink-muted)]">
          No bills found.{" "}
          <Link href="/billing" className="text-[var(--color-primary)] hover:underline">
            Create your first one.
          </Link>
        </p>
      ) : (
        <>
          <table className="w-full max-w-2xl border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border)] text-left text-[var(--color-ink-muted)]">
                <th className="py-2">Bill #</th>
                <th className="py-2">Date</th>
                <th className="py-2">Customer</th>
                <th className="py-2 text-right">Items</th>
                <th className="py-2 text-right">Total</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {displayBills.map((bill) => (
                <tr key={bill.id} className="border-b border-[var(--color-border)]">
                  <td className="py-2">
                    <Link
                      href={`/bills/${bill.id}`}
                      className="text-[var(--color-primary)] hover:underline"
                    >
                      #{bill.billNumber}
                    </Link>
                  </td>
                  <td className="py-2 text-[var(--color-ink-muted)]">
                    {formatDate(bill.createdAt)}
                  </td>
                  <td className="py-2 text-[var(--color-ink-muted)]">
                    {bill.customer?.name || "Walk-in"}
                  </td>
                  <td className="py-2 text-right tnum">{bill.items.length}</td>
                  <td className="py-2 text-right tnum">{formatMoney(bill.totalAmount.toString())}</td>
                  <td className="py-2 text-right">
                    <Link
                      href={`/bills/${bill.id}/pdf`}
                      className="text-[var(--color-primary)] hover:underline text-sm"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      PDF
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Pagination">
            <span className="text-[var(--color-ink-muted)]">
              Page {page} • {displayBills.length} of {displayBills.length + (hasNextPage ? "+" : "")} results
            </span>
            <div className="flex gap-2">
              {prevPage && (
                <Link
                  href={buildUrl(prevPage)}
                  className="px-3 py-1 border border-[var(--color-border)] rounded hover:bg-[var(--color-surface)]"
                >
                  Previous
                </Link>
              )}
              {nextPage && nextCursor && (
                <Link
                  href={buildUrl(nextPage, { createdAt: nextCursor.createdAt, id: nextCursor.id })}
                  className="px-3 py-1 border border-[var(--color-border)] rounded hover:bg-[var(--color-surface)]"
                >
                  Next
                </Link>
              )}
            </div>
          </nav>
        </>
      )}
    </div>
  );
}