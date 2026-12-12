import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "AWS Route 53 Clone — DNS Management Console",
  description:
    "Full-stack AWS Route 53 management console clone for Hosted Zones and DNS Resource Record Sets.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f2f3f3] text-[#16191f] antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
