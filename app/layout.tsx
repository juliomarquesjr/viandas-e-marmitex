import { AUTH_THEME_BOOTSTRAP_SCRIPT } from "@/app/components/AuthThemeProvider";
import { CUSTOMER_THEME_BOOTSTRAP_SCRIPT } from "@/app/(customer)/lib/theme";
import { Providers } from "@/app/components/Providers";
import { ViewportVars } from "./components/ViewportVars";
import { DesktopWindowFrame } from "@/app/components/DesktopWindowFrame";
import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Fontes no projeto, e não em next/font/google: ver app/fonts/README.md
const geistSans = localFont({
  src: "./fonts/geist-latin.woff2",
  weight: "100 900",
  variable: "--font-geist-sans",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  weight: "100 900",
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Sabores de Casa",
  description: "PDV e gerenciamento para delivery de marmitas",
  // Sistema privado: nenhum mecanismo de busca indexa, guarda cópia ou segue links (ver app/robots.ts)
  robots: {
    index: false,
    follow: false,
    nocache: true,
    noarchive: true,
    nosnippet: true,
    noimageindex: true,
    googleBot: {
      index: false,
      follow: false,
      noarchive: true,
      nosnippet: true,
      noimageindex: true,
    },
  },
  icons: {
    icon: [
      { url: "/img/icon.png", type: "image/png" },
    ],
    apple: {
      url: "/img/icon.png",
      type: "image/png",
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <script dangerouslySetInnerHTML={{ __html: AUTH_THEME_BOOTSTRAP_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: CUSTOMER_THEME_BOOTSTRAP_SCRIPT }} />
        <Providers>
          <ViewportVars />
          <DesktopWindowFrame>{children}</DesktopWindowFrame>
        </Providers>
      </body>
    </html>
  );
}
