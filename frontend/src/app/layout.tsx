import type { Metadata } from "next";
import { Open_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import "@cloudscape-design/global-styles/index.css";
import "./globals.css";

const openSans = Open_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-open-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Route 53 | AWS Management Console",
  description:
    "High-fidelity AWS Route 53 management console clone for Hosted Zones and DNS Resource Record Sets.",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("route53_theme");if(t==="dark"||(!t&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.classList.add("dark","awsui-dark-mode");document.documentElement.style.colorScheme="dark";}else{document.documentElement.classList.remove("dark","awsui-dark-mode");document.documentElement.style.colorScheme="light";}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={openSans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-white font-[var(--font-open-sans),var(--console-font-sans)] text-[#000716] antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
