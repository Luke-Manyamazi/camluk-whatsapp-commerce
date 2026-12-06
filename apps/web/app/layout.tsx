import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/roboto";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import AuthGuard from "@/components/auth-guard";
import { themeScript } from "@/components/shell/theme";
import { QueryProvider } from "@/lib/query";

export const metadata: Metadata = {
  title: {
    default: "EzGro BusinessOS: WhatsApp sales, CRM and AI growth for growing businesses",
    template: "%s · EzGro BusinessOS",
  },
  description:
    "EzGro BusinessOS runs your WhatsApp sales, CRM and an AI engine that finds, qualifies and pitches new customers — with your approval at every step.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        <QueryProvider>
          <AuthGuard>{children}</AuthGuard>
        </QueryProvider>
      </body>
    </html>
  );
}
