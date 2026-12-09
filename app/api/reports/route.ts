// lib/types/reports.ts
export enum ReportType {
  REVENUE = 'revenue',
  TOP_PRODUCTS = 'topProducts',
  LOW_STOCK = 'lowStock',
}

export type DateRangeParams = {
  from: Date;
  to: Date;
  type: ReportType;
  granularity?: 'day' | 'week' | 'month';
};

export type RevenueDataPoint = {
  period: string;
  revenue: number;
  orderCount: number;
};

export type TopProductDataPoint = {
  productId: string;
  productName: string;
  sku: string;
  totalQuantity: number;
  totalRevenue: number;
};

export type LowStockDataPoint = {
  productId: string;
  productName: string;
  sku: string;
  currentStock: number;
  threshold: number;
};

export type ReportResponse<T> = {
  data: T[];
  meta: {
    from: string;
    to: string;
    type: ReportType;
    granularity?: 'day' | 'week' | 'month';
  };
};
```

```typescript
// app/api/reports/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
  ReportType,
  DateRangeParams,
  ReportResponse,
  RevenueDataPoint,
  TopProductDataPoint,
  LowStockDataPoint,
} from '@/lib/types/reports';

const dateRangeSchema = z.object({
  from: z.string().datetime({ offset: true }).transform((s) => new Date(s)),
  to: z.string().datetime({ offset: true }).transform((s) => new Date(s)),
  type: z.nativeEnum(ReportType),
  granularity: z.enum(['day', 'week', 'month']).optional().default('day'),
});

function validateDateRange(params: DateRangeParams): { valid: boolean; error?: string } {
  if (params.from > params.to) {
    return { valid: false, error: 'Start date must be before end date' };
  }
  const maxRange = 365 * 24 * 60 * 60 * 1000; // 1 year in ms
  if (params.to.getTime() - params.from.getTime() > maxRange) {
    return { valid: false, error: 'Date range cannot exceed 1 year' };
  }
  return { valid: true };
}

async function getRevenueReport(
  from: Date,
  to: Date,
  granularity: 'day' | 'week' | 'month'
): Promise<RevenueDataPoint[]> {
  const truncMap = {
    day: "date_trunc('day', \"createdAt\")",
    week: "date_trunc('week', \"createdAt\")",
    month: "date_trunc('month', \"createdAt\")",
  };

  const truncExpr = truncMap[granularity];

  const results = await prisma.$queryRaw<{
    period: Date;
    revenue: bigint;
    order_count: bigint;
  }[]>`
    SELECT 
      ${prisma.$queryRawUnsafe(truncExpr)} as period,
      COALESCE(SUM("totalAmount"), 0) as revenue,
      COUNT(*) as order_count
    FROM "Bill"
    WHERE "createdAt" >= ${from} AND "createdAt" <= ${to}
      AND "status" = 'COMPLETED'
    GROUP BY ${prisma.$queryRawUnsafe(truncExpr)}
    ORDER BY period ASC
  `;

  return results.map((row) => ({
    period: row.period.toISOString().split('T')[0],
    revenue: Number(row.revenue) / 100, // Convert from cents
    orderCount: Number(row.order_count),
  }));
}

async function getTopProductsReport(
  from: Date,
  to: Date,
  limit: number = 10
): Promise<TopProductDataPoint[]> {
  const results = await prisma.$queryRaw<{
    product_id: string;
    product_name: string;
    sku: string;
    total_quantity: bigint;
    total_revenue: bigint;
  }[]>`
    SELECT 
      p.id as product_id,
      p.name as product_name,
      p.sku,
      COALESCE(SUM(bi.quantity), 0) as total_quantity,
      COALESCE(SUM(bi.quantity * bi.unitPrice), 0) as total_revenue
    FROM "BillItem" bi
    JOIN "Bill" b ON bi."billId" = b.id
    JOIN "Product" p ON bi."productId" = p.id
    WHERE b."createdAt" >= ${from} AND b."createdAt" <= ${to}
      AND b."status" = 'COMPLETED'
    GROUP BY p.id, p.name, p.sku
    ORDER BY total_quantity DESC
    LIMIT ${limit}
  `;

  return results.map((row) => ({
    productId: row.product_id,
    productName: row.product_name,
    sku: row.sku,
    totalQuantity: Number(row.total_quantity),
    totalRevenue: Number(row.total_revenue) / 100,
  }));
}

async function getLowStockReport(threshold: number = 5): Promise<LowStockDataPoint[]> {
  const results = await prisma.$queryRaw<{
    id: string;
    name: string;
    sku: string;
    stock: number;
  }[]>`
    SELECT id, name, sku, stock
    FROM "Product"
    WHERE stock <= ${threshold}
    ORDER BY stock ASC
  `;

  return results.map((row) => ({
    productId: row.id,
    productName: row.name,
    sku: row.sku,
    currentStock: row.stock,
    threshold,
  }));
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const rawParams = {
      from: searchParams.get('from'),
      to: searchParams.get('to'),
      type: searchParams.get('type'),
      granularity: searchParams.get('granularity') || 'day',
    };

    const parseResult = dateRangeSchema.safeParse(rawParams);
    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: 'Invalid query parameters',
          details: parseResult.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { from, to, type, granularity } = parseResult.data;
    const validation = validateDateRange({ from, to, type, granularity });
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    let data: RevenueDataPoint[] | TopProductDataPoint[] | LowStockDataPoint[] = [];

    switch (type) {
      case ReportType.REVENUE:
        data = await getRevenueReport(from, to, granularity);
        break;
      case ReportType.TOP_PRODUCTS:
        data = await getTopProductsReport(from, to);
        break;
      case ReportType.LOW_STOCK:
        data = await getLowStockReport();
        break;
      default:
        return NextResponse.json({ error: 'Unknown report type' }, { status: 400 });
    }

    const response: ReportResponse<typeof data> = {
      data,
      meta: {
        from: from.toISOString(),
        to: to.toISOString(),
        type,
        granularity: type === ReportType.REVENUE ? granularity : undefined,
      },
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Reports API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}