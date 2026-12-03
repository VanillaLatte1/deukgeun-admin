import type { Metadata } from "next";
import { cookies } from "next/headers";

import AppChrome from "@/components/app-chrome";
import { ToastProvider } from "@/components/ui/toast";
import { ADMIN_COOKIE_NAME, readAdminSessionCookie } from "@/lib/auth";
import "./globals.css";
import "./refinement.css";
import "./hallmark.css";
import "@/components/ui/toast.css";
import "@/components/ui/button.css";
import "@/components/ui/form-controls.css";
import "@/components/ui/badge.css";

export const metadata: Metadata = {
  title: "득근둑근 Backoffice",
  description: "운동 모임 운영진 백오피스",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const session = await readAdminSessionCookie(cookieStore.get(ADMIN_COOKIE_NAME)?.value);
  return (
    <html lang="ko" className="font-sans">
      <body>
        <ToastProvider><AppChrome adminId={session?.adminId}>{children}</AppChrome></ToastProvider>
      </body>
    </html>
  );
}
