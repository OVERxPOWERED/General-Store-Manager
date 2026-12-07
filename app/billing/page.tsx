"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Product, Customer, BillItem } from "@/lib/types";

interface CustomerSearchResult {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  balance: number;
  address: string | null;
}

interface ProductSearchResult {
  id: string;
  name: string;
  sku: string;
  salePrice: number;
  purchasePrice: number;
  stock: number;
  unit: string;
  gstRate: number;
}

export default function BillingPage() {
  const router = useRouter();
  
  // Customer state
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSearchResult | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerSuggestions, setCustomerSuggestions] = useState<CustomerSearchResult[]>([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [customerSearchLoading, setCustomerSearchLoading] = useState(false);

  // Product state
  const [productSearch, setProductSearch] = useState("");
  const [productSuggestions, setProductSuggestions] = useState<ProductSearchResult[]>([]);
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [productSearchLoading, setProductSearchLoading] = useState(false);

  // Bill items state
  const [billItems, setBillItems] = useState<BillItem[]>([]);
  
  // Form state
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "UPI" | "CARD" | "CREDIT">("CASH");
  const [discount, setDiscount] = useState(0);
  const [taxAmount, setTaxAmount] = useState(0);
  const [notes, setNotes] = useState("");
  
  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Computed totals
  const subtotal = billItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const totalGst = billItems.reduce((sum, item) => sum + item.gstAmount, 0);
  const grandTotal = subtotal + totalGst - discount + taxAmount;

  // Debounce timer refs
  const customerDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const productDebounceRef = useRef<NodeJS.Timeout | null>(null);

  // Customer search with debounce
  const searchCustomers = useCallback(async (query: string) => {
    if (!query.trim() || query.length < 2) {
      setCustomerSuggestions([]);
      return;
    }

    setCustomerSearchLoading(true);
    try {
      const response = await fetch(`/api/customers?search=${encodeURIComponent(query)}&limit=10`);
      if (response.ok) {
        const data = await response.json();
        setCustomerSuggestions(data.customers || []);
      } else {
        setCustomerSuggestions([]);
      }
    } catch (err) {
      console.error("Customer search error:", err);
      setCustomerSuggestions([]);
    } finally {
      setCustomerSearchLoading(false);
    }
  }, []);

  // Product search with debounce
  const searchProducts = useCallback(async (query: string) => {
    if (!query.trim() || query.length < 2) {
      setProductSuggestions([]);
      return;
    }

    setProductSearchLoading(true);
    try {
      const response = await fetch(`/api/products?search=${encodeURIComponent(query)}&limit=10`);
      if (response.ok) {
        const data = await response.json();
        setProductSuggestions(data.products || []);
      } else {
        setProductSuggestions([]);
      }
    } catch (err) {
      console.error("Product search error:", err);
      setProductSuggestions([]);
    } finally {
      setProductSearchLoading(false);
    }
  }, []);

  // Handle customer input change
  const handleCustomerSearchChange = (value: string) => {
    setCustomerSearch(value);
    setShowCustomerDropdown(true);
    
    if (customerDebounceRef.current) {
      clearTimeout(customerDebounceRef.current);
    }
    
    customerDebounceRef.current = setTimeout(() => {
      searchCustomers(value);
    }, 300);
  };

  // Handle product input change
  const handleProductSearchChange = (value: string) => {
    setProductSearch(value);
    setShowProductDropdown(true);
    
    if (productDebounceRef.current) {
      clearTimeout(productDebounceRef.current);
    }
    
    productDebounceRef.current = setTimeout(() => {
      searchProducts(value);
    }, 300);
  };

  // Select customer
  const handleCustomerSelect = (customer: CustomerSearchResult) => {
    setSelectedCustomer(customer);
    setCustomerSearch(customer.name);
    setCustomerSuggestions([]);
    setShowCustomerDropdown(false);
    setError(null);
  };

  // Clear customer selection
  const handleClearCustomer = () => {
    setSelectedCustomer(null);
    setCustomerSearch("");
    setCustomerSuggestions([]);
  };

  // Select product and add to bill
  const handleProductSelect = (product: ProductSearchResult) => {
    // Check if product already in bill
    const existingIndex = billItems.findIndex(item => item.productId === product.id);
    
    if (existingIndex >= 0) {
      // Increment quantity
      const updatedItems = [...billItems];
      updatedItems[existingIndex] = {
        ...updatedItems[existingIndex],
        quantity: updatedItems[existingIndex].quantity + 1,
        lineTotal: (updatedItems[existingIndex].quantity + 1) * updatedItems[existingIndex].unitPrice,
        gstAmount: ((updatedItems[existingIndex].quantity + 1) * updatedItems[existingIndex].unitPrice * updatedItems[existingIndex].gstRate) / 100,
      };
      setBillItems(updatedItems);
    } else {
      // Add new item
      const newItem: BillItem = {
        id: crypto.randomUUID(),
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity: 1,
        unitPrice: product.salePrice,
        gstRate: product.gstRate,
        gstAmount: (product.salePrice * product.gstRate) / 100,
        lineTotal: product.salePrice,
        unit: product.unit,
      };
      setBillItems(prev => [...prev, newItem]);
    }
    
    setProductSearch("");
    setProductSuggestions([]);
    setShowProductDropdown(false);
  };

  // Update item quantity
  const updateItemQuantity = (itemId: string, quantity: number) => {
    if (quantity <= 0) {
      removeItem(itemId);
      return;
    }
    
    setBillItems(prev => prev.map(item => {
      if (item.id !== itemId) return item;
      const lineTotal = quantity * item.unitPrice;
      return {
        ...item,
        quantity,
        lineTotal,
        gstAmount: (lineTotal * item.gstRate) / 100,
      };
    }));
  };

  // Update item price
  const updateItemPrice = (itemId: string, unitPrice: number) => {
    setBillItems(prev => prev.map(item => {
      if (item.id !== itemId) return item;
      const lineTotal = item.quantity * unitPrice;
      return {
        ...item,
        unitPrice,
        lineTotal,
        gstAmount: (lineTotal * item.gstRate) / 100,
      };
    }));
  };

  // Remove item
  const removeItem = (itemId: string) => {
    setBillItems(prev => prev.filter(item => item.id !== itemId));
  };

  // Validate form
  const validateForm = (): boolean => {
    if (billItems.length === 0) {
      setError("Please add at least one item to the bill");
      return false;
    }
    
    if (paymentMethod === "CREDIT" && !selectedCustomer) {
      setError("Customer is required for credit sales");
      return false;
    }
    
    if (discount < 0) {
      setError("Discount cannot be negative");
      return false;
    }
    
    if (discount > subtotal + totalGst) {
      setError("Discount cannot exceed bill amount");
      return false;
    }
    
    return true;
  };

  // Submit bill
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validateForm()) return;
    
    setIsSubmitting(true);
    setError(null);
    setSuccess(null);
    
    try {
      const payload = {
        items: billItems.map(item => ({
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          gstRate: item.gstRate,
        })),
        customerId: selectedCustomer?.id || null,
        paymentMethod,
        discount,
        taxAmount,
        notes,
      };
      
      const response = await fetch("/api/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || "Failed to create bill");
      }
      
      setSuccess("Bill created successfully!");
      
      // Reset form after short delay
      setTimeout(() => {
        setBillItems([]);
        setSelectedCustomer(null);
        setCustomerSearch("");
        setDiscount(0);
        setTaxAmount(0);
        setNotes("");
        setPaymentMethod("CASH");
        setSuccess(null);
        router.push(`/billing/${data.bill.id}`);
      }, 1500);
      
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (customerDebounceRef.current) clearTimeout(customerDebounceRef.current);
      if (productDebounceRef.current) clearTimeout(productDebounceRef.current);
    };
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest(".customer-search-container")) {
        setShowCustomerDropdown(false);
      }
      if (!target.closest(".product-search-container")) {
        setShowProductDropdown(false);
      }
    };
    
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <h1 className="text-2xl font-bold text-gray-900">New Bill</h1>
            <div className="flex items-center gap-4">
              <a 
                href="/bills" 
                className="text-gray-600 hover:text-gray-900 font-medium"
              >
                View Bills
              </a>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Alerts */}
        {(error || success) && (
          <div className="mb-6" role="alert">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-2 flex items-center justify-between">
                <span>{error}</span>
                <button 
                  onClick={() => setError(null)}
                  className="text-red-500 hover:text-red-700 font-bold text-xl leading-none px-2"
                  aria-label="Dismiss error"
                >
                  ×
                </button>
              </div>
            )}
            {success && (
              <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg flex items-center justify-between">
                <span>{success}</span>
                <button 
                  onClick={() => setSuccess(null)}
                  className="text-green-500 hover:text-green-700 font-bold text-xl leading-none px-2"
                  aria-label="Dismiss success"
                >
                  ×
                </button>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Panel - Customer & Product Search */}
          <div className="lg:col-span-1 space-y-6">
            {/* Customer Selection */}
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Customer</h2>
              
              <div className="customer-search-container relative">
                <label htmlFor="customer-search" className="sr-only">Search customer</label>
                <div className="relative">
                  <input
                    id="customer-search"
                    type="text"
                    value={customerSearch}
                    onChange={(e) => handleCustomerSearchChange(e.target.value)}
                    onFocus={() => customerSearch.length >= 2 && setShowCustomerDropdown(true)}
                    placeholder={selectedCustomer ? "" : "Search customer by name, phone..."}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                    autoComplete="off"
                    aria-autocomplete="list"
                    aria-controls="customer-suggestions"
                    aria-expanded={showCustomerDropdown && customerSuggestions.length > 0}
                  />
                  {customerSearchLoading && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <svg className="animate-spin h-5 w-5 text-gray-400" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                    </div>
                  )}
                </div>
                
                {selectedCustomer && (
                  <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-medium text-blue-900">{selectedCustomer.name}</p>
                        <p className="text-sm text-blue-700">{selectedCustomer.phone}</p>
                        {selectedCustomer.email && (
                          <p className="text-sm text-blue-700">{selectedCustomer.email}</p>
                        )}
                        <div className="mt-2 flex items-center gap-2">
                          <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                            selectedCustomer.balance > 0 
                              ? "bg-red-100 text-red-800" 
                              : selectedCustomer.balance < 0 
                                ? "bg-green-100 text-green-800" 
                                : "bg-gray-100 text-gray-800"
                          }`}>
                            {selectedCustomer.balance > 0 
                              ? `Due: ₹${selectedCustomer.balance.toFixed(2)}` 
                              : selectedCustomer.balance < 0 
                                ? `Advance: ₹${Math.abs(selectedCustomer.balance).toFixed(2)}` 
                                : "Settled"}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={handleClearCustomer}
                        className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                        aria-label="Remove customer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                )}
                
                {/* Customer Suggestions Dropdown */}
                {showCustomerDropdown && customerSuggestions.length > 0 && !selectedCustomer && (
                  <ul 
                    id="customer-suggestions"
                    className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-auto"
                    role="listbox"
                  >