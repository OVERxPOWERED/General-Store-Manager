import { prisma } from "@/lib/prisma";
import { ProductsClient } from "./ProductsClient";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Products",
};

interface SearchParams {
  page?: string;
  q?: string;
  category?: string;
}

const ITEMS_PER_PAGE = 25;

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const resolvedSearchParams = await searchParams;
  const page = Math.max(1, parseInt(resolvedSearchParams.page || "1", 10));
  const q = resolvedSearchParams.q || "";
  const category = resolvedSearchParams.category || "";

  const skip = (page - 1) * ITEMS_PER_PAGE;

  const where = {
    ...(q && { name: { contains: q, mode: "insensitive" as const } }),
    ...(category && { category }),
  };

  const [products, categories, totalCount] = await Promise.all([
    prisma.product.findMany({
      where,
      take: ITEMS_PER_PAGE + 1,
      skip,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        sku: true,
        category: true,
        price: true,
        stock: true,
      },
    }),
    prisma.product.groupBy({
      by: ["category"],
      where: { category: { not: null } },
      orderBy: { category: "asc" },
    }),
    prisma.product.count({ where }),
  ]);

  const hasNextPage = products.length > ITEMS_PER_PAGE;
  const displayProducts = hasNextPage ? products.slice(0, ITEMS_PER_PAGE) : products;
  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);

  const categoryOptions = categories
    .map((c) => c.category)
    .filter((c): c is string => c !== null);

  return (
    <ProductsClient
      initialProducts={displayProducts.map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        category: p.category,
        price: p.price.toString(),
        stock: p.stock,
      }))}
      initialPage={page}
      totalPages={totalPages}
      hasNextPage={hasNextPage}
      searchQuery={q}
      selectedCategory={category}
      categories={categoryOptions}
    />
  );
}