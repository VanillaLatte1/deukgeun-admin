"use client";

import { Menu, ShieldCheck } from "lucide-react";
import Image from "next/image";
import { usePathname } from "next/navigation";

import PageTransition from "@/components/page-transition";
import SidebarMenu from "@/components/sidebar-menu";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

type AppChromeProps = {
  children: React.ReactNode;
  adminId?: string | null;
};

export default function AppChrome({ children, adminId }: AppChromeProps) {
  const pathname = usePathname();
  const isLoginPage = pathname === "/login";

  if (isLoginPage) {
    return <PageTransition>{children}</PageTransition>;
  }

  return (
    <>
      <div className="bg-layer" />
      <div className="app-shell">
        <aside className="sidebar desktop-sidebar">
          <div className="sidebar-brand">
            <div className="logo-badge">
              <Image src="/logo.png" alt="득근둑근 로고" className="logo-image" width={80} height={40} priority />
            </div>
            <div className="sidebar-brand-copy">
              <strong>득근둑근</strong>
              <span>운영 백오피스</span>
            </div>
          </div>
          <SidebarMenu />
          <div className="sidebar-footer">
            <p className="sidebar-footnote">건강한 루틴을 더 간결하게</p>
            <div className="sidebar-account">
              <span className="sidebar-account-name" title={adminId ?? "관리자"}>
                <ShieldCheck size={16} aria-hidden="true" />
                <strong>{adminId ?? "관리자"}</strong>
              </span>
              <form action="/auth/logout" method="post">
                <Button variant="outline" size="sm" type="submit">로그아웃</Button>
              </form>
            </div>
          </div>
        </aside>

        <section className={`main-area${pathname === "/" ? " is-dashboard" : ""}`}>
          <header className="mobile-topbar">
            <Sheet>
              <SheetTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="메뉴 열기"
                  />
                }
              >
                <Menu size={18} />
              </SheetTrigger>
              <SheetContent side="left" className="mobile-sheet" showCloseButton>
                <SheetHeader className="mobile-sheet-head">
                  <div className="mobile-sheet-brand">
                    <div className="logo-badge mobile-sheet-logo">
                      <Image src="/logo.png" alt="득근둑근 로고" className="logo-image" width={80} height={40} />
                    </div>
                    <div>
                      <SheetTitle>득근둑근 Backoffice</SheetTitle>
                      <SheetDescription>관리자 메뉴</SheetDescription>
                    </div>
                  </div>
                </SheetHeader>
                <div className="mobile-sheet-body">
                  <SidebarMenu
                    className="mobile-menu-list"
                    itemClassName="mobile-menu-card"
                    closeOnSelect
                  />
                  <form action="/auth/logout" method="post" className="mobile-logout-form">
                    <Button variant="outline" className="mobile-logout-action" type="submit">
                      로그아웃
                    </Button>
                  </form>
                </div>
              </SheetContent>
            </Sheet>

            <div className="mobile-topbar-brand">
              <div className="logo-badge mobile-topbar-logo">
                <Image src="/logo.png" alt="득근둑근 로고" className="logo-image" width={80} height={40} />
              </div>
            </div>
          </header>

          <main className="content">
            <PageTransition>{children}</PageTransition>
          </main>
        </section>
      </div>
    </>
  );
}
