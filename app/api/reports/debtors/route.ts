import { requireAdmin } from '@/lib/staff-session';
import { paginateArray, parsePagination } from '@/lib/pagination';
import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";

type GroupTotals = Record<string, number>;

function aggregateTotals(entries: { customerId: string | null; _sum: { totalCents: number | null } }[]): GroupTotals {
    return entries.reduce<GroupTotals>((acc, entry) => {
        if (!entry.customerId) {
            return acc;
        }

        const total = entry._sum.totalCents ?? 0;
        acc[entry.customerId] = (acc[entry.customerId] ?? 0) + total;
        return acc;
    }, {});
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
    // Lista paginada no servidor (padrão top 20); o resumo agregado
    // (quantos devedores e saldo total) vem junto, sem baixar todos.
    const pagination = parsePagination(new URL(request.url).searchParams, { defaultSize: 20 });
    if ('error' in pagination) {
      return NextResponse.json({ error: pagination.error }, { status: 400 });
    }
    try {
        const pendingTotals = await prisma.order.groupBy({
            by: ["customerId"],
            where: {
                customerId: {
                    not: null,
                },
                status: "pending",
                paymentMethod: {
                    not: "ficha_payment",
                },
            },
            _sum: {
                totalCents: true,
            },
        });

        if (pendingTotals.length === 0) {
            return NextResponse.json({
                data: [],
                pagination: { page: pagination.page, size: pagination.size, total: 0, pages: 0, hasNext: false, hasPrevious: false },
                summary: { totalDebtors: 0, totalBalanceCents: 0 },
            });
        }

        const paymentTotals = await prisma.order.groupBy({
            by: ["customerId"],
            where: {
                customerId: {
                    not: null,
                },
                paymentMethod: "ficha_payment",
            },
            _sum: {
                totalCents: true,
            },
        });

        const pendingMap = aggregateTotals(pendingTotals);
        const paymentMap = aggregateTotals(paymentTotals);

        // Saldos agregados no banco (groupBy); a resposta é só a página pedida.
        const balances = Object.keys(pendingMap)
            .map((customerId) => {
                const pendingCents = pendingMap[customerId] ?? 0;
                const paymentsCents = paymentMap[customerId] ?? 0;
                return { customerId, pendingCents, paymentsCents, balanceCents: pendingCents - paymentsCents };
            })
            .filter((entry) => entry.balanceCents > 0)
            .sort((a, b) => b.balanceCents - a.balanceCents);

        const summary = {
            totalDebtors: balances.length,
            totalBalanceCents: balances.reduce((sum, entry) => sum + entry.balanceCents, 0),
        };
        const page = paginateArray(balances, pagination);

        const customers = await prisma.customer.findMany({
            where: { id: { in: page.data.map((entry) => entry.customerId) } },
            select: { id: true, name: true, phone: true },
        });
        const customerIndex = new Map(customers.map((customer) => [customer.id, customer]));

        const debtors = page.data
            .map((entry) => {
                const customer = customerIndex.get(entry.customerId);
                if (!customer) return null;
                return { ...entry, name: customer.name, phone: customer.phone };
            })
            .filter((entry) => entry !== null);

        return NextResponse.json({ data: debtors, pagination: page.pagination, summary });
    } catch (error) {
        console.error("Error fetching top debtors:", error);
        return NextResponse.json({ error: "Failed to fetch top debtors" }, { status: 500 });
    }
}
