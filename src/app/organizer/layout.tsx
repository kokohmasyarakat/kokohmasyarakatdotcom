import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Who may open a page is checked per tournament, in the page and in every action (requireOrganizer).
export default async function OrganizerLayout({ children }: { children: ReactNode }) {
  const { organizer } = await getMessages();
  return <NextIntlClientProvider messages={{ organizer }}>{children}</NextIntlClientProvider>;
}
