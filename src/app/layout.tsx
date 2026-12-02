import type { Metadata } from "next";

import AppChrome from "@/components/app-chrome";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";
import "./refinement.css";
import "./hallmark.css";
import "@/components/ui/toast.css";
import "@/components/ui/button.css";

export const metadata: Metadata = {
  title: "득근둑근 Backoffice",
  description: "운동 모임 운영진 백오피스",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="font-sans">
      <body>
        <ToastProvider><AppChrome>{children}</AppChrome></ToastProvider>
      </body>
    </html>
  );
}
