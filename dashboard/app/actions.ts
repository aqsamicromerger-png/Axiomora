"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { approveVideo } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { createSession, passwordMatches, SESSION_COOKIE, SESSION_DAYS, verifySession } from "@/lib/session";

export async function login(formData: FormData): Promise<void> {
  const cfg = getConfig();
  if (!cfg.ok) redirect("/login?error=config");
  const password = String(formData.get("password") ?? "");
  if (!passwordMatches(password, cfg.config.DASHBOARD_PASSWORD_SHA256)) {
    await new Promise((r) => setTimeout(r, 1000)); // slows down password guessing
    redirect("/login?error=wrong");
  }
  (await cookies()).set(SESSION_COOKIE, createSession(cfg.config.DASHBOARD_SESSION_SECRET), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  redirect("/");
}

export async function logout(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

export async function approve(formData: FormData): Promise<void> {
  const cfg = getConfig();
  if (!cfg.ok) redirect("/login?error=config");
  // Server actions are public endpoints: check the session again here, not only on the page
  if (!verifySession((await cookies()).get(SESSION_COOKIE)?.value, cfg.config.DASHBOARD_SESSION_SECRET)) redirect("/login");
  const date = String(formData.get("date") ?? "");
  if (formData.get("confirm") !== "yes" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    redirect(`/?error=${encodeURIComponent("Tick the box to confirm you watched the video and approve it.")}`);
  }
  const result = await approveVideo(cfg.config, date);
  redirect(`/?${result.ok ? "ok" : "error"}=${encodeURIComponent(result.message)}`);
}
