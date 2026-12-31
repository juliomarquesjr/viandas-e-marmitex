"use client";

import { TwoFactorSection } from "@/app/components/two-factor/TwoFactorSection";
import { useState } from "react";
import { PasswordSection } from "./PasswordSection";

export function SecuritySection() {
  // Trocar a senha esquece os dispositivos lembrados: a lista precisa ser relida
  const [version, setVersion] = useState(0);
  return (
    <div className="flex flex-col gap-5">
      <TwoFactorSection refreshKey={version} />
      <PasswordSection onChanged={() => setVersion((current) => current + 1)} />
    </div>
  );
}
