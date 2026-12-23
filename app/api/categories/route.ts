import { requireAdmin, requireStaff } from '@/lib/staff-session';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { MAX_CATALOG_PAGE_SIZE, paginationMeta, parsePagination } from '@/lib/pagination';

export async function GET(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  try {
    const pagination = parsePagination(new URL(request.url).searchParams, {
      defaultSize: MAX_CATALOG_PAGE_SIZE,
      maxSize: MAX_CATALOG_PAGE_SIZE,
    });
    if ('error' in pagination) {
      return NextResponse.json({ error: pagination.error }, { status: 400 });
    }
    const [categories, total] = await Promise.all([
      prisma.category.findMany({
        orderBy: { name: 'asc' },
        skip: pagination.skip,
        take: pagination.take,
        include: { _count: { select: { products: true } } },
      }),
      prisma.category.count(),
    ]);

    return NextResponse.json({
      data: categories,
      pagination: paginationMeta(pagination.page, pagination.size, total),
    });
  } catch (error) {
    console.error('Error fetching categories:', error);
    return NextResponse.json(
      { error: 'Failed to fetch categories' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  try {
    const body = await request.json();

    if (!body.name) {
      return NextResponse.json(
        { error: 'Name is required' },
        { status: 400 }
      );
    }

    const existingCategory = await prisma.category.findFirst({
      where: { name: { mode: 'insensitive', equals: body.name } }
    });

    if (existingCategory) {
      return NextResponse.json(
        { error: 'Já existe uma categoria com este nome' },
        { status: 400 }
      );
    }

    const category = await prisma.category.create({
      data: {
        name: body.name,
        icon: body.icon || null,
      }
    });

    return NextResponse.json(category);
  } catch (error) {
    console.error('Error creating category:', error);
    return NextResponse.json(
      { error: 'Failed to create category' },
      { status: 500 }
    );
  }
}
