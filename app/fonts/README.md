# Fontes

Geist, Geist Mono, Bricolage Grotesque e Figtree, nos mesmos arquivos (variáveis, subconjunto `latin`) que o Google Fonts entrega. São carregadas com `next/font/local` em `app/layout.tsx` e `app/(customer)/layout.tsx`.

Não voltar para `next/font/google`: ele baixa as fontes a cada build, e às vezes o Google devolve um endereço sem extensão que o Next não aceita. O build da Vercel falha com `Cannot read properties of null (reading '1')` (aconteceu em 24/12/2026).

Licença: SIL Open Font License 1.1, em `OFL.txt`.
