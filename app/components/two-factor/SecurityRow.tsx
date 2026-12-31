import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface SecurityRowProps {
  icon: LucideIcon;
  title: string;
  text: string;
  alert?: boolean;
  action?: ReactNode;
}

export function SecurityRow({ icon: Icon, title, text, alert, action }: SecurityRowProps) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[color:var(--foreground)]">{title}</p>
        <p className={`text-xs ${alert ? "text-red-600" : "text-[color:var(--muted-foreground)]"}`}>{text}</p>
      </div>
      {action}
    </div>
  );
}
