/** Respostas do login que não são "senha errada". Usadas no servidor (authorize) e na tela de login. */
export const TWO_FACTOR_LOGIN = {
  required: 'TWO_FACTOR_REQUIRED',
  invalid: 'TWO_FACTOR_INVALID',
  locked: 'TWO_FACTOR_LOCKED',
  setup: 'TWO_FACTOR_SETUP_REQUIRED',
} as const;

export const TWO_FACTOR_MESSAGES = {
  invalid: 'Código incorreto ou já usado. Confira o código atual no aplicativo.',
  locked: 'Muitas tentativas. Aguarde 15 minutos e tente de novo.',
} as const;

export type SecondStepReason = typeof TWO_FACTOR_LOGIN.required | typeof TWO_FACTOR_LOGIN.setup;

/** Login que passou do primeiro passo. No rosto, `password` é o token emitido pelo reconhecimento. */
export interface PendingLogin {
  email: string;
  password: string;
  method: 'password' | 'facial';
}

export const isSecondStep = (error?: string | null): error is SecondStepReason =>
  error === TWO_FACTOR_LOGIN.required || error === TWO_FACTOR_LOGIN.setup;
