import { requireStaff } from '@/lib/staff-session';
import { MAX_CATALOG_PAGE_SIZE, paginationMeta, parsePagination } from '@/lib/pagination';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';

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
    const [expenseTypes, total] = await Promise.all([
      prisma.expenseType.findMany({
        orderBy: { name: 'asc' },
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.expenseType.count(),
    ]);
    return NextResponse.json({
      data: expenseTypes,
      pagination: paginationMeta(pagination.page, pagination.size, total),
    });
  } catch (error) {
    console.error('Error fetching expense types:', error);
    return NextResponse.json(
      { error: 'Failed to fetch expense types' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await request.json();
    
    // Validação básica
    if (!body.name || body.name.trim() === '') {
      return NextResponse.json(
        { error: 'Nome é obrigatório' },
        { status: 400 }
      );
    }
    
    // Verificar se o tipo de despesa já existe
    const existingExpenseType = await prisma.expenseType.findFirst({
      where: { name: { mode: 'insensitive', equals: body.name.trim() } }
    });
    
    if (existingExpenseType) {
      return NextResponse.json(
        { error: 'Tipo de despesa com este nome já existe' },
        { status: 400 }
      );
    }
    
    const expenseType = await prisma.expenseType.create({
      data: {
        name: body.name.trim(),
        description: body.description?.trim() || null,
        active: body.active !== undefined ? body.active : true
      }
    });
    
    return NextResponse.json(expenseType);
  } catch (error) {
    console.error('Error creating expense type:', error);
    return NextResponse.json(
      { error: 'Failed to create expense type' },
      { status: 500 }
    );
  }
}
