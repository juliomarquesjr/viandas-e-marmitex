
import { authOptions } from '@/lib/auth';
import { MAX_CATALOG_PAGE_SIZE, paginationMeta, parsePagination } from '@/lib/pagination';
import prisma from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const pagination = parsePagination(new URL(request.url).searchParams, {
          defaultSize: MAX_CATALOG_PAGE_SIZE,
          maxSize: MAX_CATALOG_PAGE_SIZE,
        });
        if ('error' in pagination) {
          return NextResponse.json({ error: pagination.error }, { status: 400 });
        }
        const [paymentMethods, total] = await Promise.all([
          prisma.expensePaymentMethod.findMany({
            orderBy: { name: 'asc' },
            skip: pagination.skip,
            take: pagination.take,
          }),
          prisma.expensePaymentMethod.count(),
        ]);
        return NextResponse.json({
          data: paymentMethods,
          pagination: paginationMeta(pagination.page, pagination.size, total),
        });
    } catch (error) {
        console.error('Error fetching payment methods:', error);
        return NextResponse.json(
            { error: 'Failed to fetch payment methods' },
            { status: 500 }
        );
    }
}

export async function POST(request: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();

        if (!body.name || body.name.trim() === '') {
            return NextResponse.json(
                { error: 'Nome é obrigatório' },
                { status: 400 }
            );
        }

        const existing = await prisma.expensePaymentMethod.findUnique({
            where: { name: body.name },
        });

        if (existing) {
            return NextResponse.json(
                { error: 'Já existe um método de pagamento com este nome' },
                { status: 400 }
            );
        }

        const paymentMethod = await prisma.expensePaymentMethod.create({
            data: {
                name: body.name.trim(),
                description: body.description,
                active: body.active !== undefined ? body.active : true,
            },
        });

        return NextResponse.json(paymentMethod);
    } catch (error) {
        console.error('Error creating payment method:', error);
        return NextResponse.json(
            { error: 'Failed to create payment method' },
            { status: 500 }
        );
    }
}
