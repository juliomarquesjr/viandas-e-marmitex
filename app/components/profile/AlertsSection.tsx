import { Switch } from "@/app/components/ui/switch";
import { alertEventsFor, type AlertChannel, type AlertEvent, type AlertPreferences, type ProfileDTO } from "@/lib/profile/rules";

const EVENT_LABEL: Record<AlertEvent, string> = {
  online_order: "Pedido online esperando resposta",
  payment: "Cliente informa um pagamento",
  new_device: "Entrada na conta em aparelho novo",
};
const CHANNEL_LABEL: Record<AlertChannel, string> = { sound: "Som", whatsapp: "WhatsApp", email: "E-mail" };

interface AlertsSectionProps {
  role: string;
  alerts: AlertPreferences;
  onChange: (alerts: AlertPreferences) => void;
  /** Celular digitado: sem ele não há para onde mandar o WhatsApp. */
  phone: string;
  channels: ProfileDTO["channels"];
}

export function AlertsSection({ role, alerts, onChange, phone, channels }: AlertsSectionProps) {
  const events = alertEventsFor(role);
  // O som é dos avisos do painel; a entrada na conta só faz sentido fora dele
  const columns: AlertChannel[] = events.includes("online_order") ? ["sound", "whatsapp", "email"] : ["whatsapp", "email"];
  const notes = [
    !phone && "Preencha o celular em Meus dados para receber pelo WhatsApp.",
    !channels.whatsapp && "O WhatsApp não está configurado neste sistema.",
    !channels.email && "O envio de e-mail está desligado nas configurações do sistema.",
    columns.includes("sound") && "O som toca no painel. O botão do sino silencia só o computador em uso.",
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-xl border border-[color:var(--border)]">
        <table className="w-full table-fixed text-sm text-[color:var(--foreground)]">
          <thead className="bg-[color:var(--muted)] text-xs text-[color:var(--muted-foreground-strong)]">
            <tr>
              <th scope="col" className="px-3 py-2.5 text-left font-medium">Avisar quando</th>
              {columns.map((channel) => (
                <th key={channel} scope="col" className="w-[68px] py-2.5 text-center font-medium">{CHANNEL_LABEL[channel]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr key={event} className="border-t border-[color:var(--border)]">
                <th scope="row" className="px-3 py-3 text-left font-normal leading-snug">{EVENT_LABEL[event]}</th>
                {columns.map((channel) => (
                  <td key={channel} className="py-3 text-center align-middle">
                    {event === "new_device" && channel === "sound" ? null : (
                      <Switch
                        className="align-middle data-[state=unchecked]:bg-slate-400"
                        checked={alerts[event][channel]}
                        disabled={channel === "whatsapp" && !phone && !alerts[event].whatsapp}
                        onCheckedChange={(on) => onChange({ ...alerts, [event]: { ...alerts[event], [channel]: on } })}
                        aria-label={`${EVENT_LABEL[event]}: ${CHANNEL_LABEL[channel]}`}
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {notes.map((note) => (
        <p key={String(note)} className="text-xs text-[color:var(--muted-foreground)]">{note}</p>
      ))}
    </div>
  );
}
