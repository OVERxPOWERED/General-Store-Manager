import { prisma } from '@/lib/prisma';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

const paymentSchema = z.object({
  customerId: z.string().cuid({ message: 'Invalid customer ID format' }),
  amount: z.number().positive({ message: 'Amount must be greater than zero' }),
  note: z.string().optional().nullable(),
  billId: z.string().cuid({ message: 'Invalid bill ID format' }).optional().nullable(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validation = paymentSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { customerId, amount, note, billId } = validation.data;

    const result = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findUnique({
        where: { id: customerId },
        select: { id: true, balance: true },
      });

      if (!customer) {
        throw new Error('CUSTOMER_NOT_FOUND');
      }

      const payment = await tx.payment.create({
        data: {
          customerId,
          amount,
          note: note ?? null,
          billId: billId ?? null,
        },
      });

      await tx.customer.update({
        where: { id: customerId },
        data: {
          balance: {
            decrement: amount,
          },
        },
      });

      return { payment, updatedBalance: customer.balance - amount };
    });

    return NextResponse.json(
      {
        ...result.payment,
        customer: { id: customerId, balance: result.updatedBalance },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
    }

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Validation failed', details: error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    console.error('Payment creation error:', error);
    return NextResponse.json(
      { error: 'Failed to record payment' },
      { status: 500 }
    );
  }
}