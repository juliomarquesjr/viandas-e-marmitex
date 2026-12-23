import { requireStaff } from '@/lib/staff-session';
import { paginationMeta, parsePagination } from '@/lib/pagination';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';

const PAYMENT_METHOD_ID_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parsePaymentMethodIdsParam(raw: string | null): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((id) => PAYMENT_METHOD_ID_UUID_RE.test(id));
}

export async function GET(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams, { defaultSize: 50 });
    if ('error' in pagination) {
      return NextResponse.json({ error: pagination.error }, { status: 400 });
    }
    const { page, size: limit } = pagination;
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const typeId = searchParams.get('typeId');
    const supplierTypeId = searchParams.get('supplierTypeId');
    const paymentMethodId = searchParams.get('paymentMethodId');
    const paymentMethodIds = parsePaymentMethodIdsParam(
      searchParams.get('paymentMethodIds')
    );
    const nfChaveAcesso = searchParams.get('nfChaveAcesso');

    // Construir filtros
    const where: any = {};

    if (startDate && endDate) {
      // Usar comparação de datas usando cast para date no PostgreSQL
      // Isso garante que apenas a parte da data seja comparada, ignorando horário e timezone
      where.date = {
        gte: new Date(startDate + 'T00:00:00.000Z'),
        lte: new Date(endDate + 'T23:59:59.999Z')
      };
    } else if (startDate) {
      // Se só tem startDate, filtrar do início desse dia em diante
      where.date = {
        gte: new Date(startDate + 'T00:00:00.000Z')
      };
    } else if (endDate) {
      // Se só tem endDate, filtrar até o fim desse dia
      where.date = {
        lte: new Date(endDate + 'T23:59:59.999Z')
      };
    }

    if (typeId) {
      where.typeId = typeId;
    }

    if (supplierTypeId) {
      where.supplierTypeId = supplierTypeId;
    }

    if (paymentMethodIds.length > 0) {
      where.paymentMethodId = { in: paymentMethodIds };
    } else if (
      paymentMethodId &&
      PAYMENT_METHOD_ID_UUID_RE.test(paymentMethodId)
    ) {
      where.paymentMethodId = paymentMethodId;
    }

    if (nfChaveAcesso) {
      where.nfChaveAcesso = nfChaveAcesso;
    }

    const skip = pagination.skip;

    // Se temos filtro de data, usar query raw para comparar apenas a parte da data
    // Isso evita problemas de timezone comparando apenas a data, não o horário (como no relatório de lucros)
    if (startDate || endDate) {
      // Condições parametrizadas (Prisma.sql): nenhum valor do usuário entra
      // concatenado no SQL.
      const conditions: Prisma.Sql[] = [];

      if (startDate) {
        conditions.push(Prisma.sql`CAST(e.date AS DATE) >= CAST(${startDate} AS DATE)`);
      }
      if (endDate) {
        conditions.push(Prisma.sql`CAST(e.date AS DATE) <= CAST(${endDate} AS DATE)`);
      }
      if (typeId) {
        conditions.push(Prisma.sql`e."typeId" = ${typeId}`);
      }
      if (supplierTypeId) {
        conditions.push(Prisma.sql`e."supplierTypeId" = ${supplierTypeId}`);
      }
      if (paymentMethodIds.length > 0) {
        conditions.push(Prisma.sql`e."paymentMethodId" IN (${Prisma.join(paymentMethodIds)})`);
      } else if (paymentMethodId && PAYMENT_METHOD_ID_UUID_RE.test(paymentMethodId)) {
        conditions.push(Prisma.sql`e."paymentMethodId" = ${paymentMethodId}`);
      }
      if (nfChaveAcesso) {
        conditions.push(Prisma.sql`e."nfChaveAcesso" = ${nfChaveAcesso}`);
      }

      const whereClause = conditions.length > 0
        ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
        : Prisma.empty;

      // Buscar total
      const totalResult = await prisma.$queryRaw<[{ count: bigint }]>(
        Prisma.sql`SELECT COUNT(*)::int as count FROM "Expense" e ${whereClause}`
      );

      // Buscar despesas
      const expensesRaw = await prisma.$queryRaw<any[]>(
        Prisma.sql`SELECT e.*,
         json_build_object('id', et.id, 'name', et.name) as type,
         json_build_object('id', st.id, 'name', st.name) as "supplierType",
         CASE WHEN e."paymentMethodId" IS NOT NULL THEN
           json_build_object('id', epm.id, 'name', epm.name)
         ELSE NULL END as "paymentMethod"
         FROM "Expense" e
         INNER JOIN "ExpenseType" et ON e."typeId" = et.id
         INNER JOIN "SupplierType" st ON e."supplierTypeId" = st.id
         LEFT JOIN "ExpensePaymentMethod" epm ON e."paymentMethodId" = epm.id
         ${whereClause}
         ORDER BY e.date DESC
         LIMIT ${limit} OFFSET ${skip}`
      );

      // Converter resultados
      const expenses = expensesRaw.map((row: any) => ({
        id: row.id,
        typeId: row.typeId,
        supplierTypeId: row.supplierTypeId,
        paymentMethodId: row.paymentMethodId,
        amountCents: Number(row.amountCents),
        description: row.description,
        date: new Date(row.date),
        nfChaveAcesso: row.nfChaveAcesso ?? null,
        nfQrCodeUrl: row.nfQrCodeUrl ?? null,
        createdAt: new Date(row.createdAt),
        updatedAt: new Date(row.updatedAt),
        type: row.type,
        supplierType: row.supplierType,
        paymentMethod: row.paymentMethod
      }));

      const total = Number(totalResult[0]?.count || 0);

      return NextResponse.json({
        expenses,
        pagination: {
          ...paginationMeta(page, limit, total),
          limit,
          totalPages: Math.ceil(total / limit)
        }
      });
    }

    const [expenses, total] = await Promise.all([
      prisma.expense.findMany({
        where,
        include: {
          type: {
            select: {
              id: true,
              name: true
            }
          },
          supplierType: {
            select: {
              id: true,
              name: true
            }
          },
          paymentMethod: {
            select: {
              id: true,
              name: true
            }
          }
        },
        orderBy: { date: 'desc' },
        skip,
        take: limit
      }),
      prisma.expense.count({ where })
    ]);

    return NextResponse.json({
      expenses,
      pagination: {
        ...paginationMeta(page, limit, total),
        limit,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Error fetching expenses:', error);
    return NextResponse.json(
      { error: 'Failed to fetch expenses' },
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
    if (!body.typeId) {
      return NextResponse.json(
        { error: 'Tipo de despesa é obrigatório' },
        { status: 400 }
      );
    }

    if (!body.supplierTypeId) {
      return NextResponse.json(
        { error: 'Tipo de fornecedor é obrigatório' },
        { status: 400 }
      );
    }

    if (!body.amountCents || body.amountCents <= 0) {
      return NextResponse.json(
        { error: 'Valor da despesa deve ser maior que zero' },
        { status: 400 }
      );
    }

    if (!body.paymentMethodId) {
      return NextResponse.json(
        { error: 'Forma de pagamento é obrigatória' },
        { status: 400 }
      );
    }

    // Descrição agora é opcional
    // if (!body.description || body.description.trim() === '') { ... }

    if (!body.date) {
      return NextResponse.json(
        { error: 'Data é obrigatória' },
        { status: 400 }
      );
    }

    // Verificar se os tipos existem
    const [expenseType, supplierType] = await Promise.all([
      prisma.expenseType.findUnique({ where: { id: body.typeId } }),
      prisma.supplierType.findUnique({ where: { id: body.supplierTypeId } })
    ]);

    if (!expenseType) {
      return NextResponse.json(
        { error: 'Tipo de despesa não encontrado' },
        { status: 400 }
      );
    }

    if (!supplierType) {
      return NextResponse.json(
        { error: 'Tipo de fornecedor não encontrado' },
        { status: 400 }
      );
    }

    if (body.paymentMethodId) {
      const paymentMethod = await prisma.expensePaymentMethod.findUnique({
        where: { id: body.paymentMethodId }
      });

      if (!paymentMethod) {
        return NextResponse.json(
          { error: 'Método de pagamento não encontrado' },
          { status: 400 }
        );
      }
    }

    const expense = await prisma.expense.create({
      data: {
        typeId: body.typeId,
        supplierTypeId: body.supplierTypeId,
        paymentMethodId: body.paymentMethodId || null,
        amountCents: body.amountCents,
        description: (body.description || '').trim(),
        date: new Date(body.date + 'T00:00:00.000Z'),
        nfChaveAcesso: body.nfChaveAcesso || null,
        nfQrCodeUrl: body.nfQrCodeUrl || null,
      },
      include: {
        type: {
          select: {
            id: true,
            name: true
          }
        },
        supplierType: {
          select: {
            id: true,
            name: true
          }
        },
        paymentMethod: {
          select: {
            id: true,
            name: true
          }
        }
      }
    });

    return NextResponse.json(expense);
  } catch (error) {
    console.error('Error creating expense:', error);
    return NextResponse.json(
      { error: 'Failed to create expense' },
      { status: 500 }
    );
  }
}
