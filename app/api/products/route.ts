import { requireAdmin, requireStaff } from '@/lib/staff-session';
import { MAX_CATALOG_PAGE_SIZE, paginationMeta, parsePagination } from '@/lib/pagination';
import prisma from "@/lib/prisma";
import { del } from '@vercel/blob';
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") || "";
    const pagination = parsePagination(searchParams, { defaultSize: 50 });
    if ('error' in pagination) {
      return NextResponse.json({ error: pagination.error }, { status: 400 });
    }
    const category = searchParams.get("category") || "all";
    const status = searchParams.get("status") || "all";
    const type = searchParams.get("type") || "all";
    const variable = searchParams.get("variable") || "all";

    const where: any = {};

    // Filtro de busca
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { barcode: { contains: q } },
        { description: { contains: q, mode: "insensitive" } },
      ];
    }

    // Filtro de categoria
    if (category === "none") {
      where.categoryId = null;
    } else if (category !== "all") {
      where.categoryId = category;
    }

    // Filtro de status
    if (status === "active") {
      where.active = true;
    } else if (status === "inactive") {
      where.active = false;
    }

    // Filtro de tipo
    if (type !== "all") {
      where.productType = type;
    }

    // Filtro de variação
    if (variable === "variable") {
      where.variableProduct = true;
    } else if (variable === "standard") {
      where.variableProduct = false;
    }

    // Sempre paginado no servidor (antes, sem page/size, vinha o catálogo todo).
    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: searchParams.get("sort") === "name" ? { name: "asc" } : { createdAt: "desc" },
        include: {
          category: true,
        },
      }),
      prisma.product.count({ where }),
    ]);

    // Obter todas as categorias para o filtro
    const categories = await prisma.category.findMany({
      orderBy: { name: "asc" },
      take: MAX_CATALOG_PAGE_SIZE,
    });

    return NextResponse.json({
      data: products.map((product) => ({
        ...product,
        priceCents: product.priceCents,
        stockEnabled: product.stockEnabled,
        stock: product.stock,
        productType: product.productType,
        variableProduct: product.variableProduct,
        createdAt: product.createdAt.toISOString().split("T")[0],
        categoryId: product.categoryId,
      })),
      categories: categories.map((category) => ({
        id: category.id,
        name: category.name,
      })),
      pagination: paginationMeta(pagination.page, pagination.size, total),
      ...(searchParams.get('summary') === '1'
        ? {
            summary: await (async () => {
              const [totalAll, active, lowStock] = await Promise.all([
                prisma.product.count(),
                prisma.product.count({ where: { active: true } }),
                prisma.product.count({ where: { stockEnabled: true, stock: { lt: 10 } } }),
              ]);
              return { total: totalAll, active, inactive: totalAll - active, lowStock };
            })(),
          }
        : {}),
    });
  } catch (error) {
    console.error("Error fetching products:", error);
    return NextResponse.json(
      { error: "Failed to fetch products" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  try {
    const body = await request.json();

    // Validação básica
    if (!body.name) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    // Validação: produto deve ter priceCents OU pricePerKgCents, mas não ambos
    const hasPriceCents = body.priceCents !== undefined && body.priceCents !== null && parseInt(body.priceCents) > 0;
    const hasPricePerKgCents = body.pricePerKgCents !== undefined && body.pricePerKgCents !== null && parseInt(body.pricePerKgCents) > 0;

    if (hasPriceCents && hasPricePerKgCents) {
      return NextResponse.json(
        { error: "Product cannot have both priceCents and pricePerKgCents" },
        { status: 400 }
      );
    }

    if (!hasPriceCents && !hasPricePerKgCents) {
      return NextResponse.json(
        { error: "Product must have either priceCents or pricePerKgCents" },
        { status: 400 }
      );
    }

    const product = await prisma.product.create({
      data: {
        name: body.name,
        barcode: body.barcode,
        categoryId: body.categoryId || null,
        priceCents: hasPriceCents ? parseInt(body.priceCents) : 0,
        pricePerKgCents: hasPricePerKgCents ? parseInt(body.pricePerKgCents) : null,
        description: body.description,
        stockEnabled: body.stockEnabled || false,
        stock: body.stockEnabled && body.stock ? parseInt(body.stock) : null,
        imageUrl: body.imageUrl,
        productType: body.productType || "sellable",
        variableProduct: body.variableProduct || false,
        active: body.active !== undefined ? body.active : true,
      },
    });

    return NextResponse.json(product);
  } catch (error) {
    console.error("Error creating product:", error);
    return NextResponse.json(
      { error: "Failed to create product" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  try {
    const body = await request.json();
    const { id, ...data } = body;

    if (!id) {
      return NextResponse.json(
        { error: "Product ID is required" },
        { status: 400 }
      );
    }

    // Validação básica
    if (!data.name) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    // Validação: produto deve ter priceCents OU pricePerKgCents, mas não ambos
    const hasPriceCents = data.priceCents !== undefined && data.priceCents !== null && parseInt(data.priceCents) > 0;
    const hasPricePerKgCents = data.pricePerKgCents !== undefined && data.pricePerKgCents !== null && parseInt(data.pricePerKgCents) > 0;

    if (hasPriceCents && hasPricePerKgCents) {
      return NextResponse.json(
        { error: "Product cannot have both priceCents and pricePerKgCents" },
        { status: 400 }
      );
    }

    if (!hasPriceCents && !hasPricePerKgCents) {
      return NextResponse.json(
        { error: "Product must have either priceCents or pricePerKgCents" },
        { status: 400 }
      );
    }

    // Get current product to check for old image
    const currentProduct = await prisma.product.findUnique({
      where: { id },
      select: { imageUrl: true }
    });

    if (!currentProduct) {
      return NextResponse.json(
        { error: "Product not found" },
        { status: 404 }
      );
    }

    const product = await prisma.product.update({
      where: { id },
      data: {
        name: data.name,
        barcode: data.barcode,
        categoryId: data.categoryId || null,
        priceCents: hasPriceCents ? parseInt(data.priceCents) : 0,
        pricePerKgCents: hasPricePerKgCents ? parseInt(data.pricePerKgCents) : null,
        description: data.description,
        stockEnabled: data.stockEnabled || false,
        stock: data.stockEnabled && data.stock ? parseInt(data.stock) : null,
        imageUrl: data.imageUrl,
        productType: data.productType || "sellable",
        variableProduct: data.variableProduct || false,
        active: data.active !== undefined ? data.active : true,
      },
    });

    // Delete old image if it exists and is different from new image
    if (currentProduct.imageUrl && 
        currentProduct.imageUrl !== data.imageUrl && 
        currentProduct.imageUrl.trim()) {
      try {
        console.log('Deletando imagem antiga do produto:', currentProduct.imageUrl);
        await del(currentProduct.imageUrl);
        console.log('Imagem antiga do produto deletada com sucesso');
      } catch (deleteError) {
        console.warn('Aviso: Não foi possível deletar a imagem antiga do produto:', deleteError);
        // Don't fail the product update if old image deletion fails
      }
    }

    return NextResponse.json(product);
  } catch (error) {
    console.error("Error updating product:", error);
    return NextResponse.json(
      { error: "Failed to update product" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "Product ID is required" },
        { status: 400 }
      );
    }

    // Verificar se o produto tem vendas associadas
    const orderItemCount = await prisma.orderItem.count({
      where: { productId: id }
    });

    if (orderItemCount > 0) {
      // Se tiver vendas, fazer exclusão lógica (marcar como inativo)
      await prisma.product.update({
        where: { id },
        data: { active: false }
      });
      
      return NextResponse.json({ 
        message: "Product deactivated successfully (has associated sales)", 
        deactivated: true 
      });
    } else {
      // Se não tiver vendas, excluir fisicamente
      // First, get the product to check if it has an image
      const product = await prisma.product.findUnique({
        where: { id },
        select: { imageUrl: true }
      });

      // Delete the product from database first
      await prisma.product.delete({
        where: { id },
      });

      // Then try to delete the image from Vercel Blob (non-blocking)
      if (product?.imageUrl) {
        try {
          console.log('Deletando imagem do produto:', product.imageUrl);
          await del(product.imageUrl);
          console.log('Imagem do produto deletada com sucesso');
        } catch (deleteError) {
          console.warn('Aviso: Não foi possível deletar a imagem do produto:', deleteError);
          // Don't fail the product deletion if image deletion fails
        }
      }
      
      return NextResponse.json({ 
        message: "Product deleted successfully",
        deactivated: false
      });
    }
  } catch (error) {
    console.error("Error deleting product:", error);
    return NextResponse.json(
      { error: "Failed to delete product" },
      { status: 500 }
    );
  }
}
