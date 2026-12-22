"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { BillFormData, BillItem, Customer } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

interface CustomerSearchResult {
  customers: Customer[];
  total: number;
}

export default function BillsPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Customer search state
  const [searchQuery, setSearchQuery] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [searchDebounce, setSearchDebounce] = useState("");

  // Bill form state
  const [billData, setBillData] = useState<BillFormData>({
    customerId: null,
    items: [{ id: crypto.randomUUID(), description: "", quantity: 1, unitPrice: 0, taxRate: 0 }],
    discount: 0,
    tax: 0,
    status: "UNPAID",
    dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
    notes: "",
  });

  // Debounced customer search
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchDebounce(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (!searchDebounce.trim()) {
      setCustomers([]);
      return;
    }
    const controller = new AbortController();
    const searchCustomers = async () => {
      setIsSearching(true);
      try {
        const res = await fetch(`/api/customers/search?q=${encodeURIComponent(searchDebounce)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Failed to search customers");
        const data: CustomerSearchResult = await res.json();
        setCustomers(data.customers);
      } catch (err) {
        if (err instanceof Error && err.name !== "AbortError") {
          console.error("Customer search error:", err);
        }
      } finally {
        setIsSearching(false);
      }
    };
    searchCustomers();
    return () => controller.abort();
  }, [searchDebounce]);

  const handleCustomerSelect = useCallback((customer: Customer) => {
    setSelectedCustomer(customer);
    setBillData((prev) => ({ ...prev, customerId: customer.id }));
    setSearchQuery(customer.name);
    setShowCustomerDropdown(false);
    setCustomers([]);
  }, []);

  const handleCustomerClear = useCallback(() => {
    setSelectedCustomer(null);
    setBillData((prev) => ({ ...prev, customerId: null }));
    setSearchQuery("");
    setShowCustomerDropdown(false);
  }, []);

  const handleInputChange = useCallback((field: keyof BillFormData, value: string | number | BillItem[]) => {
    setBillData((prev) => ({ ...prev, [field]: value }));
  }, []);

  const addItem = useCallback(() => {
    setBillData((prev) => ({
      ...prev,
      items: [...prev.items, { id: crypto.randomUUID(), description: "", quantity: 1, unitPrice: 0, taxRate: 0 }],
    }));
  }, []);

  const removeItem = useCallback((index: number) => {
    setBillData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  }, []);

  const updateItem = useCallback((index: number, field: keyof BillItem, value: string | number) => {
    setBillData((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    }));
  }, []);

  const calculateTotals = useCallback(() => {
    const subtotal = billData.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    const discountAmount = subtotal * (billData.discount / 100);
    const taxableAmount = subtotal - discountAmount;
    const taxAmount = taxableAmount * (billData.tax / 100);
    const totalAmount = taxableAmount + taxAmount;
    return { subtotal, discountAmount, taxableAmount, taxAmount, totalAmount };
  }, [billData.items, billData.discount, billData.tax]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (billData.items.some((item) => !item.description || item.quantity <= 0 || item.unitPrice < 0)) {
      setError("All items must have a description, positive quantity, and non-negative price.");
      return;
    }

    const { totalAmount } = calculateTotals();
    if (totalAmount <= 0) {
      setError("Bill total must be greater than zero.");
      return;
    }

    setIsLoading(true);
    try {
      const payload = {
        ...billData,
        items: billData.items.map((item) => ({
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          taxRate: item.taxRate,
        })),
        totalAmount,
        dueDate: billData.dueDate ? new Date(billData.dueDate).toISOString() : null,
      };

      const res = await fetch("/api/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create bill");

      setSuccess(`Bill ${data.billNumber} created successfully!`);
      if (selectedCustomer && billData.status === "UNPAID") {
        setSuccess((prev) => `${prev} Customer balance updated.`);
      }

      // Reset form
      setBillData({
        customerId: null,
        items: [{ id: crypto.randomUUID(), description: "", quantity: 1, unitPrice: 0, taxRate: 0 }],
        discount: 0,
        tax: 0,
        status: "UNPAID",
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
        notes: "",
      });
      setSelectedCustomer(null);
      setSearchQuery("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred");
    } finally {
      setIsLoading(false);
    }
  };

  const totals = calculateTotals();

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold text-gray-900">Create New Bill</h1>
        <a
          href="/bills/list"
          className="text-indigo-600 hover:text-indigo-800 font-medium"
        >
          View All Bills →
        </a>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg" role="alert">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg" role="alert">
          {success}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Customer Selection Section */}
        <section className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Customer (Optional - for Credit Bills)</h2>
          
          <div className="relative">
            <label htmlFor="customer-search" className="sr-only">Search customers</label>
            <input
              id="customer-search"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowCustomerDropdown(true);
              }}
              onFocus={() => setShowCustomerDropdown(true)}
              onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 200)}
              placeholder="Search customers by name, email, or phone..."
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
              autoComplete="off"
              aria-expanded={showCustomerDropdown && customers.length > 0}
              aria-controls="customer-results"
              aria-describedby={selectedCustomer ? "selected-customer-info" : undefined}
            />
            
            {showCustomerDropdown && (
              <div 
                id="customer-results"
                className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-auto"
                role="listbox"
              >
                {isSearching && (
                  <div className="px-4 py-3 text-center text-gray-500">Searching...</div>
                )}
                {!isSearching && customers.length === 0 && searchDebounce && (
                  <div className="px-4 py-3 text-center text-gray-500">No customers found</div>
                )}
                {customers.map((customer) => (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => handleCustomerSelect(customer)}
                    className="w-full px-4 py-3 text-left hover:bg-gray-50 border-t border-gray-100 first:border-t-0 flex items-center justify-between focus:outline-none focus:bg-gray-50"
                    role="option"
                    aria-selected={selectedCustomer?.id === customer.id}
                  >
                    <div>
                      <p className="font-medium text-gray-900">{customer.name}</p>
                      <p className="text-sm text-gray-500">
                        {customer.email || customer.phone || "No contact info"}
                      </p>
                    </div>
                    <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                      customer.balance > 0 
                        ? "bg-red-100 text-red-700" 
                        : customer.balance < 0 
                        ? "bg-green-100 text-green-700" 
                        : "bg-gray-100 text-gray-700"
                    }`}>
                      {formatCurrency(customer.balance)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {selectedCustomer && (
            <div 
              id="selected-customer-info"
              className="mt-4 p-4 bg-indigo-50 border border-indigo-200 rounded-lg flex items-center justify-between"
              role="status"
              aria-live="polite"
            >
              <div>
                <p className="font-medium text-indigo-900">{selectedCustomer.name}</p>
                <p className="text-sm text-indigo-700">
                  {selectedCustomer.email} • {selectedCustomer.phone}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm text-indigo-600">Current Balance</p>
                <p className={`font-semibold text-lg ${
                  selectedCustomer.balance > 0 ? "text-red-600" : 
                  selectedCustomer.balance < 0 ? "text-green-600" : "text-indigo-600"
                }`}>
                  {formatCurrency(selectedCustomer.balance)}
                </p>
                <p className="text-xs text-indigo-500 mt-1">
                  {selectedCustomer.balance > 0 ? "Customer owes you" : 
                   selectedCustomer.balance < 0 ? "You owe customer" : "Settled"}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCustomerClear}
                className="text-indigo-600 hover:text-indigo-800 font-medium text-sm"
                aria-label="Remove selected customer"
              >
                Remove
              </button>
            </div>
          )}
        </section>

        {/* Bill Items Section */}
        <section className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Bill Items</h2>
            <button
              type="button"
              onClick={addItem}
              className="px-3 py-1.5 text-sm font-medium text-indigo-600 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors"
            >
              + Add Item
            </button>
          </div>

          <div className="space-y-3">
            {billData.items.map((item, index) => (
              <div key={item.id} className="grid grid-cols-12 gap-3 items-start p-4 bg-gray-50 rounded-lg border border-gray-100">
                <div className="col-span-12 md:col-span-4">
                  <label className="block text-xs font-medium text-gray-500 mb-1">Description</label>
                  <input
                    type="text"
                    value={item.description}
                    onChange={(e) => updateItem(index, "description", e.target.value)}
                    placeholder="Item description"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                    required
                  />
                </div>
                <div className="col-span-6 md:col-span-2">
                  <label className="block text-xs font-medium text-gray-500 mb-1">Qty</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={item.quantity}
                    onChange={(e) => updateItem(index, "quantity", parseInt(e.target.value) || 1)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                    required
                  />
                </div>
                <div className="col-span-6 md:col-span-2">
                  <label className="block text-xs font-medium text-gray-500 mb-1">Unit Price</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={item.unitPrice}
                    onChange={(e) => updateItem(index, "unitPrice", parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                    required
                  />
                </div>
                <div className="col-span-6 md:col-span-2">
                  <label className="block text-xs font-medium text-gray-500 mb-1">Tax %</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={item.taxRate}
                    onChange={(e) => updateItem(index, "taxRate", parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                </div>
                <div className="col-span-12 md:col-span-2 flex items-end">
                  <div className="w-full">
                    <label className="block text-xs font-medium text-gray-500 mb-1">Line Total</label>
                    <div className="px-3 py-2 bg-white border border-gray-300 rounded-lg font-mono font-medium text-gray-900">
                      {formatCurrency(item.quantity * item.unitPrice * (1 + item.taxRate / 100))}
                    </div>
                  </div>
                </div>
                {billData.items.length > 1 && (
                  <div className="col-span-12 md:col-span-1 flex items-end">