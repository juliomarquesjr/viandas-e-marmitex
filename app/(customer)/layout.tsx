import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { CustomerShell } from "./components/CustomerShell";
import "./customer.css";

// Fontes no projeto, e não em next/font/google: ver app/fonts/README.md
const display = localFont({
  src: "../fonts/bricolage-grotesque-latin.woff2",
  weight: "500 800",
  variable: "--font-bricolage",
  display: "swap",
});

const body = localFont({
  src: "../fonts/figtree-latin.woff2",
  weight: "400 700",
  variable: "--font-figtree",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Área do cliente",
};

// viewport-fit=cover libera env(safe-area-inset-*) para as barras do topo e de baixo
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1b1e" },
  ],
};

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return <CustomerShell fontClassName={`${display.variable} ${body.variable}`}>{children}</CustomerShell>;
}
