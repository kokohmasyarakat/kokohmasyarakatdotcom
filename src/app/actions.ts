"use server";

import { cookies } from "next/headers";

export async function setLocale(locale: string) {
  const value = locale === "en" ? "en" : "id";
  (await cookies()).set("locale", value, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
