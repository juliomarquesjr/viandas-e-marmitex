import { after } from 'next/server';
import { EmailService } from '@/lib/email';
import type { SystemConfig } from '@/lib/types';
import prisma from '@/lib/prisma';
import { sendWhatsAppText } from '@/lib/whatsapp-service';
import { isMissingTable } from './service';
import { alertEventsFor, parseAlerts, type AlertEvent } from './rules';

interface AlertMessage {
  subject: string;
  text: string;
}

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

async function sendEmail(to: string, { subject, text }: AlertMessage) {
  const mailer = new EmailService();
  await mailer.configure((await prisma.systemConfig.findMany({ where: { category: 'email' } })) as SystemConfig[]);
  await mailer.sendEmail({ to, subject, text, html: `<p>${escapeHtml(text)}</p>` });
}

/** Avisa por WhatsApp e e-mail quem pediu, em "Meu perfil", para receber este tipo de aviso. */
async function alertStaff(event: AlertEvent, message: AlertMessage, onlyUserId?: string) {
  const profiles = await prisma.userProfile.findMany({
    where: { userId: onlyUserId, user: { active: true } },
    select: { phone: true, alerts: true, user: { select: { email: true, role: true } } },
  });
  const sends = profiles.flatMap(({ phone, alerts, user }) => {
    if (!alertEventsFor(user.role).includes(event)) return [];
    const wants = parseAlerts(alerts)[event];
    return [
      ...(wants.whatsapp && phone ? [sendWhatsAppText(phone, message.text)] : []),
      ...(wants.email ? [sendEmail(user.email, message)] : []),
    ];
  });
  for (const result of await Promise.allSettled(sends)) {
    if (result.status === 'rejected') {
      console.error(`[avisos] ${event} não enviado:`, result.reason instanceof Error ? result.reason.message : 'erro');
    }
  }
}

/** Envia depois da resposta: um WhatsApp ou e-mail lento ou fora do ar nunca atrasa nem derruba quem gerou o aviso. */
export function alertStaffLater(event: AlertEvent, message: AlertMessage, onlyUserId?: string) {
  after(() =>
    alertStaff(event, message, onlyUserId).catch((error) => {
      if (!isMissingTable(error)) console.error(`[avisos] ${event}:`, error);
    })
  );
}
