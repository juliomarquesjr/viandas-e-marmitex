import prisma from "@/lib/prisma";
import NextAuth, { DefaultSession } from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import { AuthOptions } from "next-auth"
import { registerLogin } from "@/lib/profile/login"
import { sessionProfile } from "@/lib/profile/service"
import { verifyStaffCredentials } from "@/lib/staff-login"
import { TWO_FACTOR_LOGIN } from "@/lib/two-factor/errors"
import {
  isRequiredNow,
  isTrustedDevice,
  loadTwoFactor,
  trustThisDevice,
  verifySecondFactor,
} from "@/lib/two-factor/service"

// Extender o tipo padrão do NextAuth para incluir role e id
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: string;
      displayName?: string | null;
      homePage?: string | null;
    } & DefaultSession["user"]
  }

  interface User {
    role: string;
    id: string;
    image?: string | null;
    displayName?: string | null;
    homePage?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: string;
    image?: string | null;
    displayName?: string | null;
    homePage?: string | null;
  }
}

/**
 * Segundo passo do login. Só volta normalmente quando o login pode seguir; senão lança o motivo, que chega
 * à tela em `result.error` do signIn.
 */
async function requireSecondFactor(
  user: { id: string; role: string },
  credentials: { code?: string; remember?: string } | undefined,
  userAgent: string | null
) {
  const { available, record } = await loadTwoFactor(user.id);
  if (!available) return;

  if (!record?.enabledAt) {
    // Exigida e ainda não cadastrada: a própria tela de login leva ao cadastro, ninguém fica de fora
    if (await isRequiredNow(user.role)) throw new Error(TWO_FACTOR_LOGIN.setup);
    return;
  }

  if (await isTrustedDevice(user.id, user.role)) return;
  if (!credentials?.code) throw new Error(TWO_FACTOR_LOGIN.required);

  const result = await verifySecondFactor(user.id, credentials.code);
  if (result !== "ok") throw new Error(TWO_FACTOR_LOGIN[result]);
  if (credentials.remember === "true") await trustThisDevice(user.id, user.role, userAgent);
}

export const authOptions: AuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        code: { label: "Código de verificação", type: "text" },
        remember: { label: "Lembrar este dispositivo", type: "text" }
      },
      async authorize(credentials, req) {
        // Senha e rosto passam pelo mesmo caminho: o segundo passo vale para os dois
        const user = await verifyStaffCredentials(credentials?.email, credentials?.password);
        if (!user) return null;

        await requireSecondFactor(user, credentials, req?.headers?.["user-agent"] ?? null);
        await registerLogin(user, req?.headers?.["user-agent"] ?? null);

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          image: user.imageUrl ?? null,
          ...(await sessionProfile(user.id)),
        };
      }
    })
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.image = user.image ?? null;
        token.picture = user.image ?? null;
        token.displayName = user.displayName;
        token.homePage = user.homePage;
      }

      // O conteúdo de `update()` vem do navegador e qualquer um pode forjá-lo (inclusive o cargo).
      // Ele só avisa que algo mudou: os dados são sempre relidos do banco.
      if (trigger === "update" && token.id) {
        const current = await prisma.user.findUnique({
          where: { id: token.id },
          select: { name: true, email: true, role: true, imageUrl: true },
        });
        if (current) {
          token.name = current.name;
          token.email = current.email;
          token.role = current.role;
          token.image = current.imageUrl;
          // NextAuth usa `picture` em alguns fluxos internos; manter alinhado evita sessão sem foto no cliente.
          token.picture = current.imageUrl;
          Object.assign(token, await sessionProfile(token.id));
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
        session.user.displayName = token.displayName ?? null;
        session.user.homePage = token.homePage ?? null;
        const img =
          (token.image as string | null | undefined) ??
          (token.picture as string | null | undefined);
        session.user.image = img ?? null;
      }
      return session;
    }
  },
  pages: {
    signIn: "/auth/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  secret: process.env.NEXTAUTH_SECRET,
};

export default NextAuth(authOptions);