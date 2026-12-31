"use client";

import { errorMessage, twoFactorRequest, type TwoFactorStatus } from "@/app/components/two-factor/api";
import { CodeOrRecoveryInput } from "@/app/components/two-factor/CodeInput";
import { Button } from "@/app/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/app/components/ui/dialog";
import { Input } from "@/app/components/ui/input";
import { ShieldOff } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

interface ResetTwoFactorDialogProps {
  user: { id: string; name: string };
  onClose: () => void;
  onReset: () => void;
}

/** Celular perdido: o administrador remove a verificação de outro usuário, confirmando a própria identidade. */
export function ResetTwoFactorDialog({ user, onClose, onReset }: ResetTwoFactorDialogProps) {
  const [asksCode, setAsksCode] = useState<boolean | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    twoFactorRequest<TwoFactorStatus>("")
      .then((status) => setAsksCode(status.enabled))
      .catch((err) => setError(errorMessage(err)));
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await twoFactorRequest("/reset", "POST", { userId: user.id, confirmation });
      onReset();
    } catch (err) {
      setError(errorMessage(err));
      setConfirmation("");
      setLoading(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="p-0 sm:max-w-md">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>
              <ShieldOff className="h-5 w-5" />
              Redefinir verificação
            </DialogTitle>
            <DialogDescription>
              {user.name} volta a entrar só com a senha ou o rosto, e os dispositivos lembrados são esquecidos.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5 bg-[color:var(--card)] px-6 py-5">
            {asksCode ? (
              <CodeOrRecoveryInput label="Código do seu aplicativo" value={confirmation} onChange={setConfirmation} autoFocus />
            ) : (
              <>
                <label htmlFor="reset-confirmation" className="text-sm font-medium text-[color:var(--foreground)]">
                  Sua senha
                </label>
                <Input
                  id="reset-confirmation"
                  type="password"
                  autoComplete="current-password"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  disabled={asksCode === null}
                  required
                />
              </>
            )}
            {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
          </div>
          <DialogFooter className="justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" loading={loading} disabled={asksCode === null}>
              Redefinir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
