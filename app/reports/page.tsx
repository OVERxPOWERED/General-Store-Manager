import { PrismaClient } from '@prisma/client';
import { formatMoney } from '@/lib/format';
import Link from 'next/link';

const prisma = new PrismaClient();

type Granularity = 'day' | 'week' | 'month';
type Tab = 'revenue' | 'topProducts' | 'lowStock';

interface DateRange {
  from: Date;
  to: Date;
}

interface RevenueDataPoint {
  period: string;
  revenue: number;
  bills: number;
}

interface TopProductDataPoint {
  product: string;
  sku: string;
  qtySold: number;
  revenue: number;
}

interface LowStockDataPoint {
  product: string;
  sku: string;
  currentStock: number;
  threshold: number;
}

async function fetchRevenueData(dateRange: DateRange, granularity: Granularity): Promise<RevenueDataPoint[]> {
  const { from, to } = dateRange;
  
  const bills = await prisma.bill.findMany({
    where: {
      createdAt: { gte: from, lte: to },
      status: 'COMPLETED',
    },
    select: {
      createdAt: true,
      total: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  const grouped = new Map<string, { revenue: number; bills: number }>();
  
  for (const bill of bills) {
    let key: string;
    const date = bill.createdAt;
    
    if (granularity === 'day') {
      key = date.toISOString().split('T')[0];
    } else if (granularity === 'week') {
      const weekStart = new Date(date);
      weekStart.setDate(date.getDate() - date.getDay());
      key = weekStart.toISOString().split('T')[0];
    } else {
      key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    }
    
    const existing = grouped.get(key) || { revenue: 0, bills: 0 };
    existing.revenue += Number(bill.total);
    existing.bills += 1;
    grouped.set(key, existing);
  }

  return Array.from(grouped.entries())
    .map(([period, data]) => ({ period, ...data }))
    .sort((a, b) => a.period.localeCompare(b.period));
}

async function fetchTopProductsData(dateRange: DateRange): Promise<TopProductDataPoint[]> {
  const { from, to } = dateRange;
  
  const billItems = await prisma.billItem.findMany({
    where: {
      bill: {
        createdAt: { gte: from, lte: to },
        status: 'COMPLETED',
      },
    },
    include: {
      product: {
        select: { name: true, sku: true },
      },
    },
  });

  const aggregated = new Map<string, { product: string; sku: string; qtySold: number; revenue: number }>();
  
  for (const item of billItems) {
    const key = item.product.id;
    const existing = aggregated.get(key) || { 
      product: item.product.name, 
      sku: item.product.sku, 
      qtySold: 0, 
      revenue: 0 
    };
    existing.qtySold += item.qty;
    existing.revenue += Number(item.lineTotal);
    aggregated.set(key, existing);
  }

  return Array.from(aggregated.values())
    .sort((a, b) => b.qtySold - a.qtySold)
    .slice(0, 20);
}

async function fetchLowStockData(): Promise<LowStockDataPoint[]> {
  const products = await prisma.product.findMany({
    where: {
      trackStock: true,
      stock: { lte: prisma.product.fields.lowStockThreshold },
    },
    select: {
      name: true,
      sku: true,
      stock: true,
      lowStockThreshold: true,
    },
    orderBy: { stock: 'asc' },
  });

  return products.map(p => ({
    product: p.name,
    sku: p.sku,
    currentStock: p.stock,
    threshold: p.lowStockThreshold,
  }));
}

function getDefaultDateRange(): DateRange {
  const to = new Date();
  to.setHours(23, 59, 59, 999);
  const from = new Date(to);
  from.setDate(to.getDate() - 29);
  from.setHours(0, 0, 0, 0);
  return { from, to };
}

function formatPeriod(period: string, granularity: Granularity): string {
  const date = new Date(period + 'T00:00:00');
  if (granularity === 'day') {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } else if (granularity === 'week') {
    return `Week of ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  }
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

async function getInitialData() {
  const dateRange = getDefaultDateRange();
  const [revenue, topProducts, lowStock] = await Promise.all([
    fetchRevenueData(dateRange, 'day'),
    fetchTopProductsData(dateRange),
    fetchLowStockData(),
  ]);
  return { revenue, topProducts, lowStock, dateRange };
}

export default async function ReportsPage() {
  const initialData = await getInitialData();
  
  return <ReportsDashboard initialData={initialData} />;
}

'use client';

import { useState, useMemo } from 'react';
import { formatMoney } from '@/lib/format';
import Link from 'next/link';

interface InitialData {
  revenue: RevenueDataPoint[];
  topProducts: TopProductDataPoint[];
  lowStock: LowStockDataPoint[];
  dateRange: DateRange;
}

interface ReportsDashboardProps {
  initialData: InitialData;
}

function ReportsDashboard({ initialData }: ReportsDashboardProps) {
  const [dateRange, setDateRange] = useState<DateRange>(initialData.dateRange);
  const [granularity, setGranularity] = useState<Granularity>('day');
  const [activeTab, setActiveTab] = useState<Tab>('revenue');
  const [revenueData, setRevenueData] = useState<RevenueDataPoint[]>(initialData.revenue);
  const [topProductsData, setTopProductsData] = useState<TopProductDataPoint[]>(initialData.topProducts);
  const [lowStockData, setLowStockData] = useState<LowStockDataPoint[]>(initialData.lowStock);
  const [isLoading, setIsLoading] = useState(false);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        from: dateRange.from.toISOString(),
        to: dateRange.to.toISOString(),
        granularity,
      });
      
      const [revenueRes, topProductsRes, lowStockRes] = await Promise.all([
        fetch(`/api/reports/revenue?${params}`),
        fetch(`/api/reports/top-products?${params}`),
        fetch('/api/reports/low-stock'),
      ]);
      
      const [revenue, topProducts, lowStock] = await Promise.all([
        revenueRes.json(),
        topProductsRes.json(),
        lowStockRes.json(),
      ]);
      
      setRevenueData(revenue);
      setTopProductsData(topProducts);
      setLowStockData(lowStock);
    } catch (error) {
      console.error('Failed to fetch reports:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDateRangeChange = (newRange: DateRange) => {
    setDateRange(newRange);
    fetchData();
  };

  const handleGranularityChange = (newGranularity: Granularity) => {
    setGranularity(newGranularity);
    fetchData();
  };

  const presets = [
    { label: '7d', days: 7 },
    { label: '30d', days: 30 },
    { label: '90d', days: 90 },
  ];

  const applyPreset = (days: number) => {
    const to = new Date();
    to.setHours(23, 59, 59, 999);
    const from = new Date(to);
    from.setDate(to.getDate() - (days - 1));
    from.setHours(0, 0, 0, 0);
    handleDateRangeChange({ from, to });
  };

  const formatDateInput = (date: Date) => date.toISOString().split('T')[0];

  const BarChart = ({ data, maxValue, height = 200, width = '100%' }: { 
    data: { label: string; value: number }[]; 
    maxValue: number;
    height?: number;
    width?: string | number;
  }) => {
    const barWidth = data.length > 0 ? (Number(width) / data.length) * 0.8 : 0;
    const gap = data.length > 0 ? (Number(width) / data.length) * 0.2 : 0;
    
    return (
      <svg width={width} height={height} style={{ display: 'block' }}>
        {data.map((item, index) => {
          const barHeight = maxValue > 0 ? (item.value / maxValue) * (height - 30) : 0;
          const x = index * (barWidth + gap) + gap / 2;
          const y = height - 20 - barHeight;
          
          return (
            <g key={index}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                fill="#3b82f6"
                rx={2}
              />
              <text
                x={x + barWidth / 2}
                y={height - 5}
                textAnchor="middle"
                fontSize={10}
                fill="#6b7280"
                transform={`rotate(-45, ${x + barWidth / 2}, ${height - 5})`}
              >
                {item.label}
              </text>
              <text
                x={x + barWidth / 2}
                y={y - 4}
                textAnchor="middle"
                fontSize={10}
                fill="#374151"
                fontWeight="bold"
              >
                {formatMoney(item.value)}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const revenueChartData = useMemo(() => 
    revenueData.map(d => ({ label: formatPeriod(d.period, granularity), value: d.revenue })),
    [revenueData, granularity]
  );
  const maxRevenue = useMemo(() => Math.max(...revenueData.map(d => d.revenue), 1), [revenueData]);

  const topProductsChartData = useMemo(() => 
    topProductsData.slice(0, 10).map(d => ({ label: d.product, value: d.qtySold })),
    [topProductsData]
  );
  const maxTopProducts = useMemo(() => Math.max(...topProductsData.map(d => d.qtySold), 1), [topProductsData]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
        <div className="flex flex-wrap items-center gap-3">
          <DateRangePicker 
            value={dateRange} 
            onChange={handleDateRangeChange} 
            presets={presets}
            onPreset={applyPreset}
          />
          <GranularitySelect value={granularity} onChange={handleGranularityChange} />
        </div>
      </div>

      <TabNavigation activeTab={activeTab} onChange={setActiveTab} />

      {isLoading && <div className="flex justify-center py-12 text-gray-500">Loading...</div>}

      {activeTab === 'revenue' && (
        <RevenueTab 
          data={revenueData} 
          granularity={granularity}
          chartData={revenueChartData}
          maxValue={maxRevenue}
        />
      )}
      
      {activeTab === 'topProducts' && (
        <TopProductsTab 
          data={topProductsData}
          chartData={topProductsChartData}
          maxValue={maxTopProducts}
        />
      )}
      
      {activeTab === 'lowStock' && (
        <LowStockTab data={lowStockData} />
      )}
    </div>
  );
}

function DateRangePicker({ 
  value, 
  onChange, 
  presets, 
  onPreset 
}: { 
  value: DateRange; 
  onChange: (range: DateRange) => void;
  presets: { label: string; days: number }[];
  onPreset: (days: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1 text-sm">
        <label htmlFor="date-from" className="text-gray-600">From</label>
        <input
          id="date-from"
          type="date"
          value={formatDateInput(value.from)}
          onChange={(e) => onChange({ ...value, from: new Date(e.target.value) })}
          className="px-2 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>
      <div className="flex items-center gap-1 text-sm">
        <label htmlFor="date-to" className="text-gray-600">To</label>
        <input
          id="date-to"
          type="date"
          value={formatDateInput(value.to)}
          onChange={(e) => onChange({ ...value, to: new Date(e.target.value) })}
          className="px-2 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>
      <div className="flex items-center gap-1">
        {presets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => onPreset(preset.days)}
            className="px-3 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function GranularitySelect({ value, onChange }: { value: Granularity; onChange: (g: Granularity) => void }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as Granularity)}
      className="px-3 py-1.5 text-sm border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
    >
      <option value="day">Day</option>
      <option value="week">Week</option>
      <option value="month">Month</option>
    </select>
  );
}

function TabNavigation({ activeTab, onChange }: { activeTab: Tab; onChange: (tab: Tab) => void }) {
  const tabs: { id: Tab; label: string }[] = [
    { id: 'revenue', label: 'Revenue' },
    { id: 'topProducts', label: 'Top Products' },
    { id: 'lowStock', label: 'Low Stock' },
  ];

  return (
    <div className="border-b border-gray-200">
      <nav className="flex gap-1" role="tablist">
        {tabs.map((tab) => (
          <button