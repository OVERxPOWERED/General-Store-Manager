import { prisma } from '@/lib/prisma';
import { formatMoney } from '@/lib/utils';
import { CustomersTable } from './_components/CustomersTable';
import { AddCustomerModal } from './_components/AddCustomerModal';

export const metadata = {
  title: 'Customers',
  description: 'Manage customers and their balances',
};

async function getCustomers() {
  return prisma.customer.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: {
        select: { sales: true },
      },
    },
  });
}

export default async function CustomersPage() {
  const customers = await getCustomers();

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Customers</h1>
          <p className="text-gray-500 mt-1">Manage customer accounts and credit balances</p>
        </div>
        <AddCustomerModal />
      </div>

      <CustomersTable customers={customers} />
    </div>
  );
}