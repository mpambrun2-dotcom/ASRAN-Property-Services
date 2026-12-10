import type { Metadata } from "next";
import { AdminApp } from "@/components/admin/AdminApp";
import { AdminLogin } from "@/components/admin/AdminLogin";
import { AdminInstallButton } from "@/components/admin/AdminInstallButton";
import { adminConfigured, isAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Owner dashboard", robots: { index: false, follow: false }, manifest: "/manifest.webmanifest" };

export default async function AdminPage() {
  const signedIn = await isAdmin();
  return (
    <>
      {signedIn ? <AdminApp /> : <AdminLogin configured={adminConfigured()} />}
      <AdminInstallButton />
    </>
  );
}
