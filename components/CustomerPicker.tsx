"use client";

import { useState, useEffect, useRef, useCallback, KeyboardEvent, ChangeEvent, MouseEvent } from "react";
import { Customer } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

interface CustomerPickerProps {
  onSelect: (customer: Customer) => void;
  selectedCustomer?: Customer | null;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
}

export function CustomerPicker({
  onSelect,
  selectedCustomer,
  className = "",
  placeholder = "Search customers...",
  disabled = false,
}: CustomerPickerProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [debouncedQuery, setDebouncedQuery] = useState("");

  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const closeDropdown = useCallback(() => {
    setIsOpen(false);
    setHighlightedIndex(-1);
  }, []);

  const openDropdown = useCallback(() => {
    if (!disabled) {
      setIsOpen(true);
    }
  }, [disabled]);

  const handleSelectCustomer = useCallback(
    (customer: Customer) => {
      onSelect(customer);
      setSearchQuery(customer.name);
      closeDropdown();
      inputRef.current?.blur();
    },
    [onSelect, closeDropdown]
  );

  const handleSearch = useCallback(
    async (query: string) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = setTimeout(async () => {
        setDebouncedQuery(query);
        if (query.trim().length === 0) {
          setCustomers([]);
          return;
        }

        setIsLoading(true);
        try {
          const response = await fetch(`/api/customers/search?q=${encodeURIComponent(query)}`);
          if (response.ok) {
            const data = await response.json();
            setCustomers(data.customers || []);
            setHighlightedIndex(0);
          } else {
            setCustomers([]);
          }
        } catch (error) {
          console.error("Failed to search customers:", error);
          setCustomers([]);
        } finally {
          setIsLoading(false);
        }
      }, 300);
    },
    []
  );

  useEffect(() => {
    handleSearch(searchQuery);
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [searchQuery, handleSearch]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(event.target as Node)
      ) {
        closeDropdown();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [closeDropdown]);

  useEffect(() => {
    if (selectedCustomer) {
      setSearchQuery(selectedCustomer.name);
    }
  }, [selectedCustomer]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      switch (event.key) {
        case "ArrowDown":
          event.preventDefault();
          if (!isOpen) {
            openDropdown();
          } else {
            setHighlightedIndex((prev) =>
              prev < customers.length - 1 ? prev + 1 : prev
            );
          }
          break;
        case "ArrowUp":
          event.preventDefault();
          if (isOpen) {
            setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : 0));
          }
          break;
        case "Enter":
          event.preventDefault();
          if (isOpen && highlightedIndex >= 0 && customers[highlightedIndex]) {
            handleSelectCustomer(customers[highlightedIndex]);
          }
          break;
        case "Escape":
          closeDropdown();
          inputRef.current?.blur();
          break;
        case "Tab":
          closeDropdown();
          break;
      }
    },
    [isOpen, customers, highlightedIndex, openDropdown, closeDropdown, handleSelectCustomer]
  );

  const handleInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const value = event.target.value;
      setSearchQuery(value);
      if (!isOpen && value.trim().length > 0) {
        openDropdown();
      }
    },
    [isOpen, openDropdown]
  );

  const handleInputFocus = useCallback(() => {
    if (searchQuery.trim().length > 0 || customers.length > 0) {
      openDropdown();
    }
  }, [searchQuery, customers.length, openDropdown]);

  const handleCustomerClick = useCallback(
    (customer: Customer) => {
      handleSelectCustomer(customer);
    },
    [handleSelectCustomer]
  );

  const handleMouseEnter = useCallback((index: number) => {
    setHighlightedIndex(index);
  }, []);

  return (
    <div className={`relative w-full ${className}`}>
      <div className="relative" ref={dropdownRef}>
        <input
          ref={inputRef}
          type="text"
          value={searchQuery}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          className={`
            w-full px-4 py-2.5 text-sm border rounded-lg bg-white
            placeholder:text-gray-400
            focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent
            disabled:bg-gray-50 disabled:cursor-not-allowed
            transition-colors duration-150
            ${isOpen ? "border-primary-500" : "border-gray-300 hover:border-gray-400"}
          `}
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls="customer-dropdown"
          role="combobox"
        />
        {isLoading && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            <svg
              className="animate-spin h-5 w-5 text-gray-400"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          </div>
        )}
      </div>

      {isOpen && (customers.length > 0 || isLoading) && (
        <div
          id="customer-dropdown"
          className="absolute z-50 w-full mt-1 max-h-60 overflow-auto bg-white border border-gray-200 rounded-lg shadow-lg ring-1 ring-black ring-opacity-5"
          role="listbox"
        >
          {isLoading && (
            <div className="px-4 py-3 text-center text-sm text-gray-500">
              Searching customers...
            </div>
          )}
          {!isLoading && customers.length === 0 && searchQuery.trim().length > 0 && (
            <div className="px-4 py-3 text-center text-sm text-gray-500">
              No customers found for "{searchQuery}"
            </div>
          )}
          {!isLoading && customers.length === 0 && searchQuery.trim().length === 0 && (
            <div className="px-4 py-3 text-center text-sm text-gray-500">
              Type to search customers
            </div>
          )}
          <ul role="listbox" className="py-1">
            {customers.map((customer, index) => (
              <li
                key={customer.id}
                role="option"
                aria-selected={index === highlightedIndex}
                onClick={() => handleCustomerClick(customer)}
                onMouseEnter={() => handleMouseEnter(index)}
                className={`
                  px-4 py-2.5 text-sm cursor-pointer transition-colors duration-100
                  ${index === highlightedIndex
                    ? "bg-primary-50 text-primary-900"
                    : "text-gray-900 hover:bg-gray-50"}
                `}
              >
                <div className="flex items-center justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">{customer.name}</p>
                    {customer.phone && (
                      <p className="text-xs text-gray-500 truncate">{customer.phone}</p>
                    )}
                  </div>
                  <div className="ml-3 flex-shrink-0 text-right">
                    <p
                      className={`
                        font-mono text-sm font-medium
                        ${customer.balance > 0
                          ? "text-red-600"
                          : customer.balance < 0
                          ? "text-green-600"
                          : "text-gray-500"}
                      `}
                    >
                      {formatCurrency(customer.balance)}
                    </p>
                    <p className="text-xs text-gray-400">
                      {customer.balance > 0 ? "Owes" : customer.balance < 0 ? "Credit" : "Settled"}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}