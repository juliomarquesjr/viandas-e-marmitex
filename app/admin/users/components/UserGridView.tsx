"use client";

import * as React from "react";
import { Card, CardContent } from "@/app/components/ui/card";
import { Badge, StatusBadge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/app/components/ui/popover";
import {
  User,
  MoreVertical,
  Edit,
  Trash2,
  ShieldOff,
  Mail,
  ScanFace,
  ChevronsLeft,
  ChevronsRight,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

export type UserGridItem = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  jobTitle?: string | null;
  role: "admin" | "pdv";
  status: "active" | "inactive";
  imageUrl?: string;
  facialImageUrl?: string;
  twoFactorEnabled?: boolean;
  createdAt: string;
  updatedAt: string;
};

// =============================================================================
// MENU DE AÇÕES DO CARD
// =============================================================================

function CardActionsMenu({
  user,
  onEdit,
  onDelete,
  onFacialCapture,
  onResetTwoFactor,
}: {
  user: UserGridItem;
  onEdit: () => void;
  onDelete: () => void;
  onFacialCapture: () => void;
  onResetTwoFactor?: () => void;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="bg-white/80 backdrop-blur-sm shadow-sm hover:bg-white"
          aria-label="Ações"
          onClick={(e) => e.stopPropagation()}
        >
          <MoreVertical className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={4}
        collisionPadding={12}
        className="w-max max-w-[min(100vw-1.5rem,20rem)] p-1 bg-white text-slate-700 border-slate-200 shadow-lg"
        onCloseAutoFocus={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="flex items-center w-full whitespace-nowrap px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded-sm"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
            onFacialCapture();
          }}
        >
          <ScanFace className="h-4 w-4 mr-2 text-slate-400" />
          Reconhecimento Facial
        </button>
        <button
          type="button"
          className="flex items-center w-full whitespace-nowrap px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded-sm"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
            onEdit();
          }}
        >
          <Edit className="h-4 w-4 mr-2 text-slate-400" />
          Editar
        </button>
        {onResetTwoFactor && (
          <button
            type="button"
            className="flex items-center w-full whitespace-nowrap px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded-sm"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
              onResetTwoFactor();
            }}
          >
            <ShieldOff className="h-4 w-4 mr-2 text-slate-400" />
            Redefinir duas etapas
          </button>
        )}
        <button
          type="button"
          className="flex items-center w-full whitespace-nowrap px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-sm"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
            onDelete();
          }}
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Remover
        </button>
      </PopoverContent>
    </Popover>
  );
}

// =============================================================================
// CARD DE USUÁRIO
// =============================================================================

function UserCard({
  user,
  onEdit,
  onDelete,
  onFacialCapture,
  onResetTwoFactor,
}: {
  user: UserGridItem;
  onResetTwoFactor?: () => void;
  onEdit: (user: UserGridItem) => void;
  onDelete: (id: string) => void;
  onFacialCapture: (user: UserGridItem) => void;
}) {
  return (
    <Card
      variant="interactive"
      className="relative flex flex-col overflow-hidden group"
    >
      {/* Botão de ações */}
      <div className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
        <CardActionsMenu
          user={user}
          onEdit={() => onEdit(user)}
          onDelete={() => onDelete(user.id)}
          onFacialCapture={() => onFacialCapture(user)}
          onResetTwoFactor={onResetTwoFactor}
        />
      </div>

      {/* Avatar */}
      <div className="w-full aspect-square bg-slate-100 flex items-center justify-center overflow-hidden">
        {user.imageUrl ? (
          <img
            src={user.imageUrl}
            alt={user.name}
            className="w-full h-full object-cover"
          />
        ) : (
          <User className="h-12 w-12 text-slate-300" />
        )}
      </div>

      {/* Conteúdo */}
      <CardContent className="p-3 flex flex-col gap-1.5 flex-1">
        {/* Nome */}
        <p className="font-medium text-slate-900 text-sm leading-tight line-clamp-2">
          {user.name}
        </p>
        {user.jobTitle && <p className="truncate text-xs text-slate-600">{user.jobTitle}</p>}

        {/* Email */}
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Mail className="h-3 w-3 shrink-0" />
          <span className="truncate">{user.email}</span>
        </div>

        {/* Badge de role */}
        <Badge
          variant={user.role === "admin" ? "default" : "secondary"}
          className="text-[10px] w-fit px-1.5 py-0"
        >
          {user.role === "admin" ? "Administrador" : "PDV"}
        </Badge>

        {/* Badge de status */}
        <div className="mt-auto pt-1">
          <StatusBadge status={user.status} size="sm" />
        </div>
      </CardContent>
    </Card>
  );
}

// =============================================================================
// GRID VIEW PRINCIPAL
// =============================================================================

export interface UserGridViewProps {
  users: UserGridItem[];
  onEdit: (user: UserGridItem) => void;
  onDelete: (id: string) => void;
  onFacialCapture: (user: UserGridItem) => void;
  canResetTwoFactor: (user: UserGridItem) => boolean;
  onResetTwoFactor: (user: UserGridItem) => void;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
  };
  emptyMessage?: string;
}

export function UserGridView({
  users,
  onEdit,
  onDelete,
  onFacialCapture,
  canResetTwoFactor,
  onResetTwoFactor,
  pagination,
  emptyMessage = "Nenhum usuário encontrado",
}: UserGridViewProps) {
  const { page, pageSize, total, onPageChange, onPageSizeChange } = pagination;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);
  const pageSizeOptions = [10, 25, 50, 100];

  if (users.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-slate-400 text-sm">
          {emptyMessage}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Grid de cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1800px]:grid-cols-7 gap-4">
        {users.map((user) => (
          <UserCard
            key={user.id}
            user={user}
            onEdit={onEdit}
            onDelete={onDelete}
            onFacialCapture={onFacialCapture}
            onResetTwoFactor={canResetTwoFactor(user) ? () => onResetTwoFactor(user) : undefined}
          />
        ))}
      </div>

      {/* Paginação */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-4 py-3 border border-slate-200 rounded-xl bg-slate-50">
        <div className="text-sm text-slate-500">
          Mostrando <span className="font-medium">{startItem}</span> a{" "}
          <span className="font-medium">{endItem}</span> de{" "}
          <span className="font-medium">{total}</span> registros
        </div>

        <div className="flex items-center gap-2">
          <select
            id="user-grid-page-size"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            {pageSizeOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              onClick={() => onPageChange(1)}
              disabled={page === 1}
              aria-label="Primeira página"
            >
              <ChevronsLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => onPageChange(page - 1)}
              disabled={page === 1}
              aria-label="Página anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center gap-1 px-2">
              <span className="text-sm font-medium">{page}</span>
              <span className="text-slate-400">/</span>
              <span className="text-sm text-slate-500">{totalPages}</span>
            </div>
            <Button
              variant="outline"
              size="icon"
              onClick={() => onPageChange(page + 1)}
              disabled={page === totalPages}
              aria-label="Próxima página"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => onPageChange(totalPages)}
              disabled={page === totalPages}
              aria-label="Última página"
            >
              <ChevronsRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
