import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./globals.css";
import { HEX } from "@/lib/palette";
import { THEME_SCRIPT } from "@/lib/theme-script";
import { ProgressSync } from "@/lib/sync";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "learn.robotics — understand robots by building them", template: "%s · learn.robotics" },
  description:
    "A visual, hands-on course in robotics. From the sense–think–act loop to control, Kalman filters, SLAM, planning and navigation, then wheeled, legged, flying and manipulator robots and robot learning, with simulations you can poke, real Python and a project at the end of every chapter.",
  openGraph: {
    title: "learn.robotics",
    description: "Understand robots by simulating them, poking them and programming them.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: HEX.light.bg },
    { media: "(prefers-color-scheme: dark)", color: HEX.dark.bg },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Inline on purpose: it must run before first paint to avoid a light flash in dark mode.
            (next/script's beforeInteractive runs too late here.) React logs a dev-only notice about
            script tags when the layout re-renders after router.refresh(); it's harmless. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {children}
        <ProgressSync />
      </body>
    </html>
  );
}
