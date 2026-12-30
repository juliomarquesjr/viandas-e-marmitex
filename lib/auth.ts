import NextAuth, { DefaultSession } from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import { AuthOptions } from "next-auth"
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
    } & DefaultSession["user"]
  }

  interface User {
    role: string;
    id: string;
    image?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: string;
    image?: string | null;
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

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          image: user.imageUrl ?? null,
        };
      }
    })
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.image = user.image ?? null;
        token.picture = user.image ?? null;
      }

      if (trigger === "update" && session?.user) {
        if (session.user.name !== undefined) {
          token.name = session.user.name;
        }
        if (session.user.email !== undefined) {
          token.email = session.user.email;
        }
        if (session.user.image !== undefined) {
          token.image = session.user.image;
          // NextAuth usa `picture` em alguns fluxos internos; manter alinhado evita sessão sem foto no cliente.
          token.picture = session.user.image;
        }
        if (session.user.role !== undefined) {
          token.role = session.user.role;
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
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