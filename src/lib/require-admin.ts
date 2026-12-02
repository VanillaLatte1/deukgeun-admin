import "server-only";
import { cookies } from "next/headers";
import { ADMIN_COOKIE_NAME, verifyAdminSessionCookie } from "@/lib/auth";

export async function requireAdmin() {
  const cookieStore = await cookies();
  if (!await verifyAdminSessionCookie(cookieStore.get(ADMIN_COOKIE_NAME)?.value)) {
    throw new Error("운영진 로그인이 필요합니다. 다시 로그인해 주세요.");
  }
}
