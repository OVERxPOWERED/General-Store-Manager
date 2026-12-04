import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { formatMoney, formatDate } from '@/lib/format';
import CustomerDetailClient from './CustomerDetailClient';

async function getCustomer(id: string) {
  return prisma.customer.findUnique({
    where: { id },
    include: {
      bills: {
        include: {
          items: true,
        },
        orderBy: { createdAt: 'desc' },
      },
      payments: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });
}

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const customer = await getCustomer(id);

  if (!customer) {
    notFound();
  }

  const balance = customer.balance.toNumber();

  return (
    <CustomerDetailClient
      initialCustomer={{
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        balance,
      }}
      initialBills={customer.bills.map((bill) => ({
        id: bill.id,
        billNumber: bill.billNumber,
        date: bill.createdAt.toISOString(),
        total: bill.total.toNumber(),
        status: bill.status,
      }))}
      initialPayments={customer.payments.map((payment) => ({
        id: payment.id,
        date: payment.createdAt.toISOString(),
        amount: payment.amount.toNumber(),
        note: payment.note,
      }))}
    />
  );
}