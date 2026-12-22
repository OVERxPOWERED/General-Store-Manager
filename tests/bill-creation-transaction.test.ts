import { describe, it, expect, beforeEach, afterEach, vi, beforeAll, afterAll } from 'vitest';
import { PrismaClient, BillType, PaymentMethod, Prisma } from '@prisma/client';
import { createBill } from '@/services/bill-service';

// Mock Prisma client
const mockPrisma = {
  $transaction: vi.fn(),
  product: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  customer: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  bill: {
    create: vi.fn(),
  },
  billItem: {
    createMany: vi.fn(),
  },
  $queryRaw: vi.fn(),
} as unknown as PrismaClient;

vi.mock('@/lib/prisma', () => ({
  prisma: mockPrisma,
}));

describe('Bill Creation Transaction Logic', () => {
  let transactionCallback: (tx: any) => Promise<any>;

  beforeEach(() => {
    vi.clearAllMocks();
    
    // Capture the transaction callback
    mockPrisma.$transaction.mockImplementation(async (callback: any) => {
      transactionCallback = callback;
      const mockTx = {
        product: {
          findUnique: mockPrisma.product.findUnique,
          update: mockPrisma.product.update,
        },
        customer: {
          findUnique: mockPrisma.customer.findUnique,
          update: mockPrisma.customer.update,
        },
        bill: {
          create: mockPrisma.bill.create,
        },
        billItem: {
          createMany: mockPrisma.billItem.createMany,
        },
      };
      return callback(mockTx);
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Cash Bill Creation', () => {
    it('should decrement stock correctly and calculate total from line items', async () => {
      // Arrange
      const product1 = { id: 'prod-1', name: 'Product A', price: 100, stock: 50 };
      const product2 = { id: 'prod-2', name: 'Product B', price: 200, stock: 30 };
      
      mockPrisma.product.findUnique
        .mockResolvedValueOnce(product1)
        .mockResolvedValueOnce(product2);
      
      mockPrisma.product.update
        .mockResolvedValueOnce({ ...product1, stock: 48 })
        .mockResolvedValueOnce({ ...product2, stock: 27 });
      
      mockPrisma.bill.create.mockResolvedValue({
        id: 'bill-1',
        billNumber: 'BILL-001',
        type: BillType.SALE,
        paymentMethod: PaymentMethod.CASH,
        totalAmount: 700,
        paidAmount: 700,
        dueAmount: 0,
        items: [
          { productId: 'prod-1', quantity: 2, unitPrice: 100, total: 200 },
          { productId: 'prod-2', quantity: 3, unitPrice: 200, total: 600 },
        ],
      });

      const billData = {
        type: BillType.SALE,
        paymentMethod: PaymentMethod.CASH,
        items: [
          { productId: 'prod-1', quantity: 2 },
          { productId: 'prod-2', quantity: 3 },
        ],
      };

      // Act
      const result = await createBill(billData);

      // Assert
      expect(result).toBeDefined();
      expect(result.totalAmount).toBe(700);
      expect(result.paidAmount).toBe(700);
      expect(result.dueAmount).toBe(0);
      expect(result.paymentMethod).toBe(PaymentMethod.CASH);

      // Verify stock decrement calls
      expect(mockPrisma.product.update).toHaveBeenCalledTimes(2);
      expect(mockPrisma.product.update).toHaveBeenNthCalledWith(1, {
        where: { id: 'prod-1' },
        data: { stock: { decrement: 2 } },
      });
      expect(mockPrisma.product.update).toHaveBeenNthCalledWith(2, {
        where: { id: 'prod-2' },
        data: { stock: { decrement: 3 } },
      });

      // Verify bill creation with correct totals
      expect(mockPrisma.bill.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            totalAmount: 700,
            paidAmount: 700,
            dueAmount: 0,
            items: {
              create: expect.arrayContaining([
                expect.objectContaining({ productId: 'prod-1', quantity: 2, unitPrice: 100, total: 200 }),
                expect.objectContaining({ productId: 'prod-2', quantity: 3, unitPrice: 200, total: 600 }),
              ]),
            },
          }),
        })
      );
    });

    it('should handle single item cash bill correctly', async () => {
      const product = { id: 'prod-1', name: 'Single Product', price: 500, stock: 10 };
      
      mockPrisma.product.findUnique.mockResolvedValue(product);
      mockPrisma.product.update.mockResolvedValue({ ...product, stock: 9 });
      mockPrisma.bill.create.mockResolvedValue({
        id: 'bill-1',
        totalAmount: 500,
        paidAmount: 500,
        dueAmount: 0,
      });

      const result = await createBill({
        type: BillType.SALE,
        paymentMethod: PaymentMethod.CASH,
        items: [{ productId: 'prod-1', quantity: 1 }],
      });

      expect(result.totalAmount).toBe(500);
      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: { stock: { decrement: 1 } },
      });
    });
  });

  describe('Credit Bill Creation', () => {
    it('should decrement stock and increment customer balance by totalAmount', async () => {
      // Arrange
      const product = { id: 'prod-1', name: 'Credit Product', price: 150, stock: 20 };
      const customer = { id: 'cust-1', name: 'Credit Customer', balance: 500, creditLimit: 10000 };
      
      mockPrisma.product.findUnique.mockResolvedValue(product);
      mockPrisma.customer.findUnique.mockResolvedValue(customer);
      mockPrisma.product.update.mockResolvedValue({ ...product, stock: 15 });
      mockPrisma.customer.update.mockResolvedValue({ ...customer, balance: 1250 });
      mockPrisma.bill.create.mockResolvedValue({
        id: 'bill-1',
        type: BillType.SALE,
        paymentMethod: PaymentMethod.CREDIT,
        totalAmount: 750,
        paidAmount: 0,
        dueAmount: 750,
        customerId: 'cust-1',
      });

      const billData = {
        type: BillType.SALE,
        paymentMethod: PaymentMethod.CREDIT,
        customerId: 'cust-1',
        items: [{ productId: 'prod-1', quantity: 5 }],
      };

      // Act
      const result = await createBill(billData);

      // Assert
      expect(result).toBeDefined();
      expect(result.totalAmount).toBe(750);
      expect(result.paidAmount).toBe(0);
      expect(result.dueAmount).toBe(750);
      expect(result.paymentMethod).toBe(PaymentMethod.CREDIT);
      expect(result.customerId).toBe('cust-1');

      // Verify stock decrement
      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: { stock: { decrement: 5 } },
      });

      // Verify customer balance increment
      expect(mockPrisma.customer.update).toHaveBeenCalledWith({
        where: { id: 'cust-1' },
        data: { balance: { increment: 750 } },
      });

      // Verify bill creation
      expect(mockPrisma.bill.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            customerId: 'cust-1',
            totalAmount: 750,
            paidAmount: 0,
            dueAmount: 750,
          }),
        })
      );
    });

    it('should reject credit bill when customer exceeds credit limit', async () => {
      const product = { id: 'prod-1', name: 'Product', price: 100, stock: 10 };
      const customer = { id: 'cust-1', name: 'Customer', balance: 9500, creditLimit: 10000 };
      
      mockPrisma.product.findUnique.mockResolvedValue(product);
      mockPrisma.customer.findUnique.mockResolvedValue(customer);

      await expect(
        createBill({
          type: BillType.SALE,
          paymentMethod: PaymentMethod.CREDIT,
          customerId: 'cust-1',
          items: [{ productId: 'prod-1', quantity: 10 }], // Total: 1000, would exceed limit
        })
      ).rejects.toThrow('Credit limit exceeded');

      // Verify no stock was decremented
      expect(mockPrisma.product.update).not.toHaveBeenCalled();
      expect(mockPrisma.customer.update).not.toHaveBeenCalled();
      expect(mockPrisma.bill.create).not.toHaveBeenCalled();
    });

    it('should reject credit bill for non-existent customer', async () => {
      const product = { id: 'prod-1', name: 'Product', price: 100, stock: 10 };
      
      mockPrisma.product.findUnique.mockResolvedValue(product);
      mockPrisma.customer.findUnique.mockResolvedValue(null);

      await expect(
        createBill({
          type: BillType.SALE,
          paymentMethod: PaymentMethod.CREDIT,
          customerId: 'non-existent',
          items: [{ productId: 'prod-1', quantity: 1 }],
        })
      ).rejects.toThrow('Customer not found');
    });
  });

  describe('Insufficient Stock Handling', () => {
    it('should rollback transaction when stock is insufficient', async () => {
      const product = { id: 'prod-1', name: 'Limited Product', price: 100, stock: 5 };
      
      mockPrisma.product.findUnique.mockResolvedValue(product);

      await expect(
        createBill({
          type: BillType.SALE,
          paymentMethod: PaymentMethod.CASH,
          items: [{ productId: 'prod-1', quantity: 10 }], // Requesting more than available
        })
      ).rejects.toThrow('Insufficient stock for product: Limited Product');

      // Verify no updates were made
      expect(mockPrisma.product.update).not.toHaveBeenCalled();
      expect(mockPrisma.bill.create).not.toHaveBeenCalled();
    });

    it('should rollback all changes when one item has insufficient stock in multi-item bill', async () => {
      const product1 = { id: 'prod-1', name: 'Product A', price: 100, stock: 50 };
      const product2 = { id: 'prod-2', name: 'Product B', price: 200, stock: 5 };
      
      mockPrisma.product.findUnique
        .mockResolvedValueOnce(product1)
        .mockResolvedValueOnce(product2);

      await expect(
        createBill({
          type: BillType.SALE,
          paymentMethod: PaymentMethod.CASH,
          items: [
            { productId: 'prod-1', quantity: 10 },
            { productId: 'prod-2', quantity: 10 }, // Insufficient stock
          ],
        })
      ).rejects.toThrow('Insufficient stock for product: Product B');

      // Verify no updates were made for any product
      expect(mockPrisma.product.update).not.toHaveBeenCalled();
      expect(mockPrisma.bill.create).not.toHaveBeenCalled();
    });

    it('should rollback credit customer balance update on stock failure', async () => {
      const product = { id: 'prod-1', name: 'Product', price: 100, stock: 5 };
      const customer = { id: 'cust-1', name: 'Customer', balance: 0, creditLimit: 10000 };
      
      mockPrisma.product.findUnique.mockResolvedValue(product);
      mockPrisma.customer.findUnique.mockResolvedValue(customer);

      await expect(
        createBill({
          type: BillType.SALE,
          paymentMethod: PaymentMethod.CREDIT,
          customerId: 'cust-1',
          items: [{ productId: 'prod-1', quantity: 10 }],
        })
      ).rejects.toThrow('Insufficient stock');

      expect(mockPrisma.customer.update).not.toHaveBeenCalled();
      expect(mockPrisma.bill.create).not.toHaveBeenCalled();
    });
  });

  describe('Invalid Product Handling', () => {
    it('should return 400 error for non-existent product', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(null);

      await expect(
        createBill({
          type: BillType.SALE,
          paymentMethod: PaymentMethod.CASH,
          items: [{ productId: 'non-existent', quantity: 1 }],
        })
      ).rejects.toThrow('Product not found: non-existent');

      expect(mockPrisma.product.update).not.toHaveBeenCalled();
      expect(mockPrisma.bill.create).not.toHaveBeenCalled();
    });

    it('should return 400 for invalid product ID format', async () => {
      await expect(
        createBill({
          type: BillType.SALE,
          paymentMethod: PaymentMethod.CASH,
          items: [{ productId: '', quantity: 1 }],
        })
      ).rejects.toThrow('Product ID is required');
    });

    it('should return 400 for negative quantity', async () => {
      const product = { id: 'prod-1', name: 'Product', price: 100, stock: 10 };
      mockPrisma.product.findUnique.mockResolvedValue(product);

      await expect(
        createBill({
          type: BillType.SALE,
          paymentMethod: PaymentMethod.CASH,
          items: [{ productId: 'prod-1', quantity: -1 }],
        })
      ).rejects.toThrow('Quantity must be positive');
    });

    it('should return 400 for zero quantity', async () => {
      const product = { id: 'prod-1', name: 'Product', price: 100, stock: 10 };
      mockPrisma.product.findUnique.mockResolvedValue(product);

      await expect(
        createBill({
          type: BillType.SALE,
          paymentMethod: PaymentMethod.CASH,
          items: [{ productId: 'prod-1', quantity: 0 }],
        })
      ).rejects.toThrow('Quantity must be positive');
    });

    it('should return 400 when no items provided', async () => {
      await expect(
        createBill({
          type: BillType.SALE,
          paymentMethod: PaymentMethod.CASH,
          items: [],
        })
      ).rejects.toThrow('At least one item is required');
    });
  });

  describe('Edge Cases', () => {
    it('should handle partial payment for credit bill', async () => {
      const product = { id: 'prod-1', name: 'Product', price: 100, stock: 10 };
      const customer = { id: 'cust-1', name: 'Customer', balance: 0, creditLimit: 10000 };
      
      mockPrisma.product.findUnique.mockResolvedValue(product);
      mockPrisma.customer.findUnique.mockResolvedValue(customer);
      mockPrisma.product.update.mockResolvedValue({ ...product, stock: 5 });
      mockPrisma.customer.update.mockResolvedValue({ ...customer, balance: 500 });
      mockPrisma.bill.create.mockResolvedValue({
        id: 'bill-1',
        totalAmount: 1000,
        paidAmount: 500,
        dueAmount: 500,
        customerId: 'cust-1',
      });

      const result = await createBill({
        type: BillType.SALE,
        paymentMethod: PaymentMethod.CREDIT,
        customerId: 'cust-1',
        paidAmount: 500,
        items: [{ productId: 'prod-1', quantity: 10 }],
      });

      expect(result.paidAmount).toBe(500);
      expect(result.dueAmount).toBe(500);
      expect(mockPrisma.customer.update).toHaveBeenCalledWith({
        where: { id: 'cust-1' },
        data: { balance: { increment: 500 } }, // Only due amount added to balance
      });
    });

    it('should handle purchase bill (stock increment)', async () => {
      const product = { id: 'prod-1', name: 'Product', price: 100, stock: