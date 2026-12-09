export enum ReportType {
  Revenue = 'revenue',
  TopProducts = 'topProducts',
  LowStock = 'lowStock',
}

export enum Granularity {
  Day = 'day',
  Week = 'week',
  Month = 'month',
}

export interface DateRangeParams {
  from: Date;
  to: Date;
  granularity?: Granularity;
}

export interface RevenuePoint {
  period: string;
  revenue: number;
  billCount: number;
}

export interface TopProductPoint {
  productId: string;
  name: string;
  sku: string;
  quantitySold: number;
  revenue: number;
}

export interface LowStockProduct {
  id: string;
  name: string;
  sku: string;
  stock: number;
  threshold: number;
}

export interface RevenueReportResponse {
  data: RevenuePoint[];
  totalRevenue: number;
  totalBills: number;
  period: {
    from: string;
    to: string;
    granularity: Granularity;
  };
}

export interface TopProductsReportResponse {
  data: TopProductPoint[];
  period: {
    from: string;
    to: string;
  };
}

export interface LowStockReportResponse {
  data: LowStockProduct[];
  count: number;
}

export type ReportResponse =
  | RevenueReportResponse
  | TopProductsReportResponse
  | LowStockReportResponse;

export function validateDateRangeParams(params: unknown): params is DateRangeParams {
  if (!params || typeof params !== 'object') return false;
  const p = params as Record<string, unknown>;
  
  if (!p.from || !(p.from instanceof Date) || isNaN(p.from.getTime())) return false;
  if (!p.to || !(p.to instanceof Date) || isNaN(p.to.getTime())) return false;
  if (p.from > p.to) return false;
  
  if (p.granularity !== undefined) {
    const validGranularities = Object.values(Granularity);
    if (!validGranularities.includes(p.granularity as Granularity)) return false;
  }
  
  return true;
}

export function validateReportType(type: unknown): type is ReportType {
  return Object.values(ReportType).includes(type as ReportType);
}

export function validateGranularity(granularity: unknown): granularity is Granularity {
  return Object.values(Granularity).includes(granularity as Granularity);
}

export function parseDateRangeQuery(query: Record<string, string | string[] | undefined>): DateRangeParams | null {
  const fromStr = Array.isArray(query.from) ? query.from[0] : query.from;
  const toStr = Array.isArray(query.to) ? query.to[0] : query.to;
  const granularityStr = Array.isArray(query.granularity) ? query.granularity[0] : query.granularity;

  if (!fromStr || !toStr) return null;

  const from = new Date(fromStr);
  const to = new Date(toStr);

  if (isNaN(from.getTime()) || isNaN(to.getTime())) return null;
  if (from > to) return null;

  const params: DateRangeParams = { from, to };

  if (granularityStr && validateGranularity(granularityStr)) {
    params.granularity = granularityStr;
  }

  return params;
}