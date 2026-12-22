import { prisma } from '@/lib/prisma';
import { formatMoney } from '@/lib/format';
import Link from 'next/link';

interface CustomerWithRelations {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
  _count: {
    bills: number;
    payments: number;
  };
  bills: Array<{
    totalAmount: number;
  }>;
}

async function getCustomers(): Promise<CustomerWithRelations[]> {
  return prisma.customer.findMany({
    include: {
      _count: {
        select: {
          bills: true,
          payments: true,
        },
      },
      bills: {
        where: {
          status: 'UNPAID',
        },
        select: {
          totalAmount: true,
        },
      },
    },
    orderBy: {
      name: 'asc',
    },
  });
}

export default async function CustomersPage() {
  const customers = await getCustomers();

  const customersWithDues = customers.map((customer) => {
    const totalUnpaidAmount = customer.bills.reduce(
      (sum, bill) => sum + Number(bill.totalAmount),
      0
    );
    const totalDues = Number(customer.balance) + totalUnpaidAmount;

    return {
      ...customer,
      totalUnpaidBills: customer.bills.length,
      totalUnpaidAmount,
      totalDues,
    };
  });

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold text-gray-900">Customers</h1>
        <Link
          href="/customers/new"
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
        >
          New Customer
        </Link>
      </div>

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Name
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Phone
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Balance
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Unpaid Bills
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Total Dues
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {customersWithDues.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                  No customers found. Click "New Customer" to add one.
                </td>
              </tr>
            ) : (
              customersWithDues.map((customer) => (
                <tr key={customer.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm font-medium text-gray-900">{customer.name}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-500">{customer.phone || '—'}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div
                      className={`text-sm font-medium ${
                        Number(customer.balance) < 0 ? 'text-red-600' : 'text-green-600'
                      }`}
                    >
                      {formatMoney(customer.balance)}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-900">{customer.totalUnpaidBills}</div>
                    <div className="text-sm text-gray-500">
                      {formatMoney(customer.totalUnpaidAmount)}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div
                      className={`text-sm font-medium ${
                        customer.totalDues > 0 ? 'text-red-600' : 'text-green-600'
                      }`}
                    >
                      {formatMoney(customer.totalDues)}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                    <Link
                      href={`/customers/${customer.id}/payment`}
                      className="text-blue-600 hover:text-blue-900"
                    >
                      Record Payment
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}