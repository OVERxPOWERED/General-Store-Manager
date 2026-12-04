import { prisma } from '@/lib/prisma';
import { formatMoney } from '@/lib/utils';
import { DateRangePicker } from '@/components/reports/DateRangePicker';
import { RevenueChart } from '@/components/reports/RevenueChart';
import { BestSellingTable } from '@/components/reports/BestSellingTable';
import { LowStockTable } from '@/components/reports/LowStockTable';
import { SummaryCards } from '@/components/reports/SummaryCards';

interface SearchParams {
  dateRange?: string;
  startDate?: string;
  endDate?: string;
}

interface DateRange {
  start: Date;
  end: Date;
  label: string;
}

function parseDateRange(searchParams: SearchParams): DateRange {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  const weekStart = new Date(todayStart);
  weekStart.setDate(todayStart.getDate() - todayStart.getDay());
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);
  weekEnd.setHours(23, 59, 59, 999);

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

  const preset = searchParams.dateRange || 'today';

  if (preset === 'custom' && searchParams.startDate && searchParams.endDate) {
    return {
      start: new Date(searchParams.startDate),
      end: new Date(searchParams.endDate + 'T23:59:59.999Z'),
      label: 'Custom Range',
    };
  }

  switch (preset) {
    case 'week':
      return { start: weekStart, end: weekEnd, label: 'This Week' };
    case 'month':
      return { start: monthStart, end: monthEnd, label: 'This Month' };
    case 'today':
    default:
      return { start: todayStart, end: todayEnd, label: 'Today' };
  }
}

async function getRevenueByDay(start: Date, end: Date) {
  const bills = await prisma.bill.findMany({
    where: {
      createdAt: {
        gte: start,
        lte: end,
      },
      status: 'COMPLETED',
    },
    select: {
      createdAt: true,
      totalAmount: true,
    },
    orderBy: {
      createdAt: 'asc',
    },
  });

  const revenueByDay = new Map<string, number>();

  for (const bill of bills) {
    const dateKey = bill.createdAt.toISOString().split('T')[0];
    const current = revenueByDay.get(dateKey) || 0;
    revenueByDay.set(dateKey, current + Number(bill.totalAmount));
  }

  return Array.from(revenueByDay.entries())
    .map(([date, amount]) => ({ date, amount }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

async function getBestSellingProducts(start: Date, end: Date, limit = 10) {
  const billItems = await prisma.billItem.groupBy({
    by: ['productId'],
    where: {
      bill: {
        createdAt: {
          gte: start,
          lte: end,
        },
        status: 'COMPLETED',
      },
    },
    _sum: {
      quantity: true,
      lineTotal: true,
    },
    orderBy: {
      _sum: {
        quantity: 'desc',
      },
    },
    take: limit,
  });

  const productIds = billItems.map((item) => item.productId);
  const products = await prisma.product.findMany({
    where: {
      id: { in: productIds },
    },
    select: {
      id: true,
      name: true,
      sku: true,
    },
  });

  const productMap = new Map(products.map((p) => [p.id, p]));

  return billItems.map((item) => {
    const product = productMap.get(item.productId);
    return {
      productId: item.productId,
      name: product?.name || 'Unknown Product',
      sku: product?.sku || '',
      quantitySold: item._sum.quantity || 0,
      revenue: Number(item._sum.lineTotal || 0),
    };
  });
}

async function getLowStockProducts() {
  const products = await prisma.product.findMany({
    where: {
      isActive: true,
      trackInventory: true,
      stock: {
        lte: prisma.product.fields.lowStockThreshold,
      },
    },
    select: {
      id: true,
      name: true,
      sku: true,
      stock: true,
      lowStockThreshold: true,
      unit: true,
    },
    orderBy: {
      stock: 'asc',
    },
  });

  return products.map((p) => ({
    ...p,
    stock: Number(p.stock),
    lowStockThreshold: Number(p.lowStockThreshold),
  }));
}

async function getSummaryStats(start: Date, end: Date) {
  const [bills, lowStockCount] = await Promise.all([
    prisma.bill.findMany({
      where: {
        createdAt: { gte: start, lte: end },
        status: 'COMPLETED',
      },
      select: {
        totalAmount: true,
        id: true,
      },
    }),
    prisma.product.count({
      where: {
        isActive: true,
        trackInventory: true,
        stock: {
          lte: prisma.product.fields.lowStockThreshold,
        },
      },
    }),
  ]);

  const totalRevenue = bills.reduce((sum, bill) => sum + Number(bill.totalAmount), 0);
  const totalOrders = bills.length;
  const averageOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

  return {
    totalRevenue,
    totalOrders,
    averageOrderValue,
    lowStockCount,
  };
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const resolvedSearchParams = await searchParams;
  const dateRange = parseDateRange(resolvedSearchParams);

  const [revenueData, bestSelling, lowStock, summary] = await Promise.all([
    getRevenueByDay(dateRange.start, dateRange.end),
    getBestSellingProducts(dateRange.start, dateRange.end),
    getLowStockProducts(),
    getSummaryStats(dateRange.start, dateRange.end),
  ]);

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Reports Dashboard</h1>
          <p className="text-gray-600 mt-1">Viewing: {dateRange.label}</p>
        </div>
        <DateRangePicker
          currentPreset={resolvedSearchParams.dateRange || 'today'}
          startDate={resolvedSearchParams.startDate}
          endDate={resolvedSearchParams.endDate}
        />
      </div>

      <SummaryCards stats={summary} />

      <div className="grid gap-6 mt-8 lg:grid-cols-2">
        <section className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Revenue Trend</h2>
          <RevenueChart data={revenueData} />
        </section>

        <section className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Best-Selling Products</h2>
          <BestSellingTable products={bestSelling} />
        </section>
      </div>

      <section className="mt-8 bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Low Stock Alerts</h2>
        <LowStockTable products={lowStock} />
      </section>
    </div>
  );
}