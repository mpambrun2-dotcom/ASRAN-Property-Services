import type { Metadata } from "next";
import { AdminApp } from "@/components/admin/AdminApp";
import { AdminLogin } from "@/components/admin/AdminLogin";
import { AdminInstallButton } from "@/components/admin/AdminInstallButton";
import { adminConfigured, isAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
const robots = { index: false, follow: false };

/** The dashboard's app settings are only handed out once the owner has signed in. */
export async function generateMetadata(): Promise<Metadata> {
  return (await isAdmin()) ? { title: "Owner dashboard", robots, manifest: "/manifest.webmanifest", icons: { apple: "/owner-icon-192.png" } } : { title: "Owner dashboard", robots, manifest: null };
}

export default async function AdminPage() {
  const signedIn = await isAdmin();
  return (
    <>
      {signedIn ? <AdminApp /> : <AdminLogin configured={adminConfigured()} />}
      {signedIn && <AdminInstallButton />}
    </>
  );
}
