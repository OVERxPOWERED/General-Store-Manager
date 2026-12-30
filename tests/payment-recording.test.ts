import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { createMocks } from 'node-mocks-http';
import paymentsHandler from '@/app/api/payments/route';

const prisma = new PrismaClient();

describe('Payment Recording API', () => {
  let testCustomerId: string;

  beforeEach(async () => {
    // Create a test customer with initial balance
    const customer = await prisma.customer.create({
      data: {
        name: 'Test Customer',
        phone: '1234567890',
        balance: 1000,
      },
    });
    testCustomerId = customer.id;
  });

  afterEach(async () => {
    // Clean up test data
    await prisma.payment.deleteMany({
      where: { customerId: testCustomerId },
    });
    await prisma.customer.delete({
      where: { id: testCustomerId },
    });
  });

  describe('POST /api/payments', () => {
    it('creates Payment and decrements Customer.balance atomically', async () => {
      const { req, res } = createMocks({
        method: 'POST',
        body: {
          customerId: testCustomerId,
          amount: 250,
          method: 'CASH',
          note: 'Partial payment',
        },
      });

      await paymentsHandler(req, res);

      expect(res._getStatusCode()).toBe(201);
      const data = JSON.parse(res._getData());
      expect(data.payment).toBeDefined();
      expect(data.payment.amount).toBe(250);
      expect(data.payment.customerId).toBe(testCustomerId);
      expect(data.payment.method).toBe('CASH');

      // Verify customer balance was decremented
      const customer = await prisma.customer.findUnique({
        where: { id: testCustomerId },
      });
      expect(customer?.balance).toBe(750);
    });

    it('handles concurrent payments without race conditions', async () => {
      // Reset customer balance to 1000
      await prisma.customer.update({
        where: { id: testCustomerId },
        data: { balance: 1000 },
      });

      const paymentAmount = 100;
      const concurrentRequests = 5;

      // Create multiple concurrent payment requests
      const promises = Array.from({ length: concurrentRequests }, () => {
        const { req, res } = createMocks({
          method: 'POST',
          body: {
            customerId: testCustomerId,
            amount: paymentAmount,
            method: 'CASH',
          },
        });
        return paymentsHandler(req, res);
      });

      await Promise.all(promises);

      // Verify final balance: 1000 - (5 * 100) = 500
      const customer = await prisma.customer.findUnique({
        where: { id: testCustomerId },
      });
      expect(customer?.balance).toBe(500);

      // Verify all payments were created
      const payments = await prisma.payment.findMany({
        where: { customerId: testCustomerId },
      });
      expect(payments).toHaveLength(concurrentRequests);
      expect(payments.every((p) => p.amount === paymentAmount)).toBe(true);
    });

    it('returns 404 for invalid customerId', async () => {
      const { req, res } = createMocks({
        method: 'POST',
        body: {
          customerId: 'non-existent-id',
          amount: 100,
          method: 'CASH',
        },
      });

      await paymentsHandler(req, res);

      expect(res._getStatusCode()).toBe(404);
      const data = JSON.parse(res._getData());
      expect(data.error).toBe('Customer not found');
    });

    it('rejects negative amount', async () => {
      const { req, res } = createMocks({
        method: 'POST',
        body: {
          customerId: testCustomerId,
          amount: -50,
          method: 'CASH',
        },
      });

      await paymentsHandler(req, res);

      expect(res._getStatusCode()).toBe(400);
      const data = JSON.parse(res._getData());
      expect(data.error).toBe('Amount must be positive');
    });

    it('rejects zero amount', async () => {
      const { req, res } = createMocks({
        method: 'POST',
        body: {
          customerId: testCustomerId,
          amount: 0,
          method: 'CASH',
        },
      });

      await paymentsHandler(req, res);

      expect(res._getStatusCode()).toBe(400);
      const data = JSON.parse(res._getData());
      expect(data.error).toBe('Amount must be positive');
    });

    it('rejects payment exceeding customer balance', async () => {
      const { req, res } = createMocks({
        method: 'POST',
        body: {
          customerId: testCustomerId,
          amount: 1500, // Customer balance is 1000
          method: 'CASH',
        },
      });

      await paymentsHandler(req, res);

      expect(res._getStatusCode()).toBe(400);
      const data = JSON.parse(res._getData());
      expect(data.error).toBe('Insufficient balance');
    });

    it('validates required fields', async () => {
      const { req, res } = createMocks({
        method: 'POST',
        body: {
          customerId: testCustomerId,
          // missing amount and method
        },
      });

      await paymentsHandler(req, res);

      expect(res._getStatusCode()).toBe(400);
      const data = JSON.parse(res._getData());
      expect(data.error).toBeDefined();
    });

    it('accepts valid payment methods', async () => {
      const validMethods = ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER'];

      for (const method of validMethods) {
        // Reset balance for each test
        await prisma.customer.update({
          where: { id: testCustomerId },
          data: { balance: 1000 },
        });

        const { req, res } = createMocks({
          method: 'POST',
          body: {
            customerId: testCustomerId,
            amount: 100,
            method,
          },
        });

        await paymentsHandler(req, res);

        expect(res._getStatusCode()).toBe(201);
        const data = JSON.parse(res._getData());
        expect(data.payment.method).toBe(method);
      }
    });

    it('records payment with note', async () => {
      const { req, res } = createMocks({
        method: 'POST',
        body: {
          customerId: testCustomerId,
          amount: 200,
          method: 'UPI',
          note: 'Payment for invoice #123',
        },
      });

      await paymentsHandler(req, res);

      expect(res._getStatusCode()).toBe(201);
      const data = JSON.parse(res._getData());
      expect(data.payment.note).toBe('Payment for invoice #123');
    });
  });
});