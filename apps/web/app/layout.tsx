import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import AuthGuard from "@/components/auth-guard";
import BusinessSwitcher from "@/components/business-switcher";

export const metadata: Metadata = {
  title: "Camluk WhatsApp Commerce",
  description: "Manage your WhatsApp business assistant.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <AuthGuard>
          <BusinessSwitcher />
          {children}
        </AuthGuard>
      </body>
    </html>
  );
}
