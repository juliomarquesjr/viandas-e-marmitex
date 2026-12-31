import { requireAdmin, requireStaff } from '@/lib/staff-session';
import { enabledUserIds, forgetDevices } from '@/lib/two-factor/service';
import { parseChanges } from '@/lib/profile/rules';
import { contactsOf, isMissingTable, saveProfile } from '@/lib/profile/service';
import { paginationMeta, parsePagination } from '@/lib/pagination';
import prisma from '@/lib/prisma';
import bcrypt from "bcryptjs";
import { del } from '@vercel/blob';
import { NextResponse } from 'next/server';


// Nunca expor hash de senha nem descritor facial nas respostas.
const USER_SELECT = {
  id: true, name: true, email: true, role: true, active: true,
  imageUrl: true, facialImageUrl: true, createdAt: true, updatedAt: true,
} as const;

/** Celular e função que o administrador edita na tela Usuários. Campo ausente no corpo não muda nada. */
function contactChanges(body: Record<string, unknown>) {
  return parseChanges({ phone: body.phone, jobTitle: body.jobTitle }, 'admin');
}

async function saveContact(userId: string, data: NonNullable<ReturnType<typeof contactChanges>['data']>) {
  if (data.phone === undefined && data.jobTitle === undefined) return {};
  try {
    const { phone, jobTitle } = await saveProfile(userId, data);
    return { phone, jobTitle };
  } catch (error) {
    if (isMissingTable(error)) return {};
    throw error;
  }
}

export async function GET(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q') || '';
    const pagination = parsePagination(searchParams, { defaultSize: 50 });
    if ('error' in pagination) {
      return NextResponse.json({ error: pagination.error }, { status: 400 });
    }
    const role = searchParams.get('role') || 'all';
    const status = searchParams.get('status') || 'all';
    
    const where: any = {};
    
    // Filtro de busca
    if (q) {
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } }
      ];
    }
    
    // Filtro de role
    if (role !== 'all') {
      where.role = role;
    }
    
    // Filtro de status
    if (status !== 'all') {
      where.active = status === 'active';
    }
    
    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: 'desc' },
        select: USER_SELECT,
      }),
      prisma.user.count({ where })
    ]);
    
    // Quem usa a verificação em duas etapas só interessa (e só aparece) para o administrador
    const isAdmin = auth.staff.role === 'admin';
    const ids = users.map((user) => user.id);
    const [withTwoFactor, contacts] = isAdmin ? await Promise.all([enabledUserIds(ids), contactsOf(ids)]) : [null, null];

    return NextResponse.json({
      data: users.map(user => ({
        ...user,
        ...(withTwoFactor ? { twoFactorEnabled: withTwoFactor.has(user.id) } : {}),
        ...contacts?.get(user.id),
        status: user.active ? 'active' : 'inactive',
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString()
      })),
      pagination: paginationMeta(pagination.page, pagination.size, total),
      ...(searchParams.get('summary') === '1'
        ? {
            summary: await (async () => {
              const [totalAll, active, admins, withFacial] = await Promise.all([
                prisma.user.count(),
                prisma.user.count({ where: { active: true } }),
                prisma.user.count({ where: { role: 'admin' } }),
                prisma.user.count({ where: { facialImageUrl: { not: null } } }),
              ]);
              return { total: totalAll, active, inactive: totalAll - active, admins, withFacial };
            })(),
          }
        : {}),
    });
  } catch (error) {
    console.error('Error fetching users:', error);
    return NextResponse.json(
      { error: 'Failed to fetch users' },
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
    if (!body.name || !body.email) {
      return NextResponse.json(
        { error: 'Name and email are required' },
        { status: 400 }
      );
    }
    
    const contact = contactChanges(body);
    if (!contact.data) return NextResponse.json({ error: contact.error }, { status: 400 });

    // Verificar se o email já existe
    const existingUser = await prisma.user.findFirst({
      where: { email: body.email }
    });
    
    if (existingUser) {
      return NextResponse.json(
        { error: 'User with this email already exists' },
        { status: 400 }
      );
    }
    
    // Criptografar senha
    const hashedPassword = body.password 
      ? await bcrypt.hash(body.password, 10) 
      : await bcrypt.hash('123456', 10); // Senha padrão
    
    const user = await prisma.user.create({
      data: {
        name: body.name,
        email: body.email,
        password: hashedPassword,
        role: body.role || 'pdv',
        active: body.status === 'active',
        imageUrl: body.imageUrl || null,
        facialImageUrl: body.facialImageUrl || undefined,
        facialDescriptor: body.facialDescriptor || undefined
      },
      select: USER_SELECT,
    });
    
    return NextResponse.json({
      ...user,
      ...(await saveContact(user.id, contact.data)),
      status: user.active ? 'active' : 'inactive',
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString()
    });
  } catch (error) {
    console.error('Error creating user:', error);
    return NextResponse.json(
      { error: 'Failed to create user' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  const auth = await requireStaff();
  if ('error' in auth) return auth.error;
  try {
    const body = await request.json();
    const { id, password, ...data } = body;
    
    if (!id) {
      return NextResponse.json(
        { error: 'User ID is required' },
        { status: 400 }
      );
    }

    // PDV só edita o próprio perfil e não muda o próprio cargo/status.
    if (auth.staff.role !== 'admin') {
      if (id !== auth.staff.userId) {
        return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
      }
      delete data.role;
      delete data.status;
      delete data.phone;
      delete data.jobTitle;
    }
    const contact = contactChanges(data);
    if (!contact.data) return NextResponse.json({ error: contact.error }, { status: 400 });
    
    // Buscar usuário existente
    const existingUser = await prisma.user.findUnique({
      where: { id }
    });
    
    if (!existingUser) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }
    
    // Se está atualizando apenas dados faciais (sem name/email), não validar
    const isFacialOnlyUpdate = !data.name && !data.email && (data.facialImageUrl !== undefined || data.facialDescriptor !== undefined);
    
    // Validação básica (apenas se não for atualização apenas facial)
    if (!isFacialOnlyUpdate) {
      if (!data.name || !data.email) {
        return NextResponse.json(
          { error: 'Name and email are required' },
          { status: 400 }
        );
      }
      
      // Verificar se o email já existe em outro usuário
      const emailExists = await prisma.user.findFirst({
        where: { 
          email: data.email,
          NOT: { id }
        }
      });
      
      if (emailExists) {
        return NextResponse.json(
          { error: 'User with this email already exists' },
          { status: 400 }
        );
      }
    }
    
    // Preparar dados de atualização
    let updateData: any = {};

    // Limpar imagem de perfil antiga do Vercel Blob se uma nova URL foi enviada
    if (data.imageUrl !== undefined) {
      if (
        existingUser.imageUrl &&
        existingUser.imageUrl !== data.imageUrl &&
        existingUser.imageUrl.includes('blob.vercel-storage.com')
      ) {
        try { await del(existingUser.imageUrl); } catch {}
      }
      updateData.imageUrl = data.imageUrl || null;
    }

    // Se não for atualização apenas facial, incluir campos básicos
    if (!isFacialOnlyUpdate) {
      updateData.name = data.name;
      updateData.email = data.email;
      if (data.role !== undefined) {
        updateData.role = data.role;
      }
      if (data.status !== undefined) {
        updateData.active = data.status === 'active';
      }
    }
    
    // Atualizar senha se fornecida
    if (password) {
      updateData.password = await bcrypt.hash(password, 10);
    }
    
    // Atualizar dados faciais se fornecidos
    if (data.facialImageUrl !== undefined) {
      updateData.facialImageUrl = data.facialImageUrl || null;
    }
    
    if (data.facialDescriptor !== undefined) {
      updateData.facialDescriptor = data.facialDescriptor || null;
    }
    
    const user = await prisma.user.update({
      where: { id },
      data: updateData,
      select: USER_SELECT,
    });

    // Senha nova: todo dispositivo lembrado volta a pedir a verificação em duas etapas
    if (password) await forgetDevices(id);
    
    return NextResponse.json({
      ...user,
      ...(await saveContact(id, contact.data)),
      status: user.active ? 'active' : 'inactive',
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString()
    });
  } catch (error) {
    console.error('Error updating user:', error);
    return NextResponse.json(
      { error: 'Failed to update user' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    
    if (!id) {
      return NextResponse.json(
        { error: 'User ID is required' },
        { status: 400 }
      );
    }
    
    // Buscar imagens antes de deletar para limpeza no Vercel Blob
    const userToDelete = await prisma.user.findUnique({
      where: { id },
      select: { imageUrl: true, facialImageUrl: true }
    });

    await prisma.user.delete({
      where: { id }
    });

    // Remover imagens do Vercel Blob
    if (userToDelete?.imageUrl?.includes('blob.vercel-storage.com')) {
      try { await del(userToDelete.imageUrl); } catch {}
    }
    if (userToDelete?.facialImageUrl?.includes('blob.vercel-storage.com')) {
      try { await del(userToDelete.facialImageUrl); } catch {}
    }

    return NextResponse.json({ message: 'User deleted successfully' });
  } catch (error) {
    console.error('Error deleting user:', error);
    return NextResponse.json(
      { error: 'Failed to delete user' },
      { status: 500 }
    );
  }
}