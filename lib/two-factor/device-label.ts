/** Nome legível do navegador para a lista de dispositivos, ex.: "Chrome no Windows". */
export function describeDevice(userAgent: string | null): string {
  const ua = userAgent ?? '';
  const first = (options: [RegExp, string][], fallback: string) =>
    options.find(([pattern]) => pattern.test(ua))?.[1] ?? fallback;

  // A ordem importa: Edge e Opera também dizem "Chrome", e o Chrome também diz "Safari"
  const browser = first(
    [[/Edg/, 'Edge'], [/OPR\//, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']],
    'Navegador',
  );
  const system = first(
    [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS X/, 'Mac'], [/Linux/, 'Linux']],
    '',
  );
  return system ? `${browser} no ${system}` : browser;
}
