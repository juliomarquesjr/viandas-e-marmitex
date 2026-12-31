"use client";

import { DateField } from "@/app/components/ui/date-field";
import { dateStringSP, SAO_PAULO_OFFSET } from "@/lib/date-range";
import { useState } from "react";
import { Button } from "@/app/components/ui/button";
import {
  Select,
  SelectBox,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { Label } from "@/app/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/app/components/ui/card";
import { DeliveryStatusBadge } from "@/app/components/DeliveryStatusBadge";
import { Loader2, Save, User } from "lucide-react";
import { useToast } from "@/app/components/Toast";
import { toastCustomerNotice } from "@/app/admin/pre-orders/lib/customerNotice";

type DeliveryStatus = 
  | "pending" 
  | "preparing" 
  | "out_for_delivery" 
  | "in_transit" 
  | "delivered" 
  | "cancelled";

const QUARTERS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

const hourSP = (date: Date) =>
  date.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** O próximo quarto de hora cheio, para a hora não ficar vazia ao escolher o dia. */
const nextQuarterSP = () => {
  const now = hourSP(new Date());
  return QUARTERS.find((q) => q > now) ?? "23:45";
};

interface DeliveryStatusUpdaterProps {
  preOrderId: string;
  currentStatus: DeliveryStatus;
  deliveryPersonId?: string | null;
  estimatedDeliveryTime?: Date | string | null;
  onUpdate?: () => void;
}

export function DeliveryStatusUpdater({
  preOrderId,
  currentStatus,
  deliveryPersonId,
  estimatedDeliveryTime,
  onUpdate,
}: DeliveryStatusUpdaterProps) {
  const { showToast } = useToast();
  const [status, setStatus] = useState<DeliveryStatus>(currentStatus);
  // no horário de Brasília: em UTC, cada atualização empurrava a previsão 3 horas para a frente
  const initial = estimatedDeliveryTime ? new Date(estimatedDeliveryTime) : null;
  const [estimatedDay, setEstimatedDay] = useState(initial ? dateStringSP(initial) : "");
  const [estimatedHour, setEstimatedHour] = useState(initial ? hourSP(initial) : "");
  const [isUpdating, setIsUpdating] = useState(false);
  const hours = QUARTERS.includes(estimatedHour) || !estimatedHour ? QUARTERS : [...QUARTERS, estimatedHour].sort();

  const handleUpdate = async () => {
    setIsUpdating(true);
    try {
      const updateData: any = {
        status,
      };

      if (estimatedDay && estimatedHour) {
        updateData.estimatedDeliveryTime = new Date(`${estimatedDay}T${estimatedHour}:00${SAO_PAULO_OFFSET}`).toISOString();
      }

      const response = await fetch(`/api/pre-orders/${preOrderId}/delivery`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(updateData),
      });

      if (!response.ok) {
        throw new Error("Erro ao atualizar status");
      }

      showToast("Status atualizado com sucesso!", "success");
      toastCustomerNotice((await response.json().catch(() => null))?.customerNotice, showToast, "O status foi atualizado");
      onUpdate?.();
    } catch (error) {
      console.error("Error updating status:", error);
      showToast("Erro ao atualizar status. Tente novamente.", "error");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span>Atualizar Status de Entrega</span>
          <DeliveryStatusBadge status={currentStatus} />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="status">Status</Label>
          <Select value={status} onValueChange={(value) => setStatus(value as DeliveryStatus)}>
            <SelectTrigger id="status">
              <SelectValue placeholder="Selecione o status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">Pendente</SelectItem>
              <SelectItem value="preparing">Preparando</SelectItem>
              <SelectItem value="out_for_delivery">Saiu para Entrega</SelectItem>
              <SelectItem value="in_transit">Em Trânsito</SelectItem>
              <SelectItem value="delivered">Entregue</SelectItem>
              <SelectItem value="cancelled">Cancelado</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="estimatedTime">Tempo Estimado de Entrega</Label>
          <div className="flex gap-2">
            <DateField
              id="estimatedTime"
              value={estimatedDay}
              onValueChange={(day) => {
                setEstimatedDay(day);
                if (!estimatedHour) setEstimatedHour(nextQuarterSP());
              }}
            />
            <SelectBox
              value={estimatedHour}
              onValueChange={setEstimatedHour}
              options={hours.map((h) => ({ value: h, label: h }))}
              placeholder="Hora"
              aria-label="Hora estimada"
              disabled={!estimatedDay}
              className="w-[110px] shrink-0"
            />
          </div>
        </div>

        {deliveryPersonId && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <User className="h-4 w-4" />
            <span>Entregador atribuído</span>
          </div>
        )}

        <Button
          onClick={handleUpdate}
          disabled={isUpdating || status === currentStatus}
          className="w-full"
        >
          {isUpdating ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Atualizando...
            </>
          ) : (
            <>
              <Save className="mr-2 h-4 w-4" />
              Atualizar Status
            </>
          )}
        </Button>
      </CardContent>
    </Card>
  );
}

