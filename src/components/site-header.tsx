import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { HoverMenu } from "@/components/hover-menu";
import { LocaleSwitch } from "@/components/locale-switch";
import { LogoutButton } from "@/components/logout-button";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/session";
import { isAdmin } from "@/lib/master-admin";

export async function SiteHeader() {
  const t = await getTranslations("nav");
  const session = await getSession();
  const user = session?.user;

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-arena/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <Link href="/" className="mr-auto flex min-w-0 items-center gap-2 font-display text-base sm:gap-2.5 sm:text-2xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-kokoh.png" alt="" width={36} height={45} className="h-11 w-auto invert sm:h-12" />
          <span className="leading-none">Kokoh <span className="text-brand-hover max-[400px]:sr-only">Masyarakat</span></span>
        </Link>
        <nav aria-label="Main" className="hidden gap-1 sm:flex">
          <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("home")}</Link>
          <Link href="/tournaments" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("tournaments")}</Link>
          <Link href="/about" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("about")}</Link>
        </nav>
        <LocaleSwitch />
        {user ? (
          <HoverMenu
            summary={
            <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-lg px-2 hover:bg-muted">
              {user.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.image} alt="" width={28} height={28} className="size-7 rounded-full object-cover" />
              ) : (
                <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                  {user.displayName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="sr-only sm:not-sr-only sm:text-sm sm:font-medium">{user.displayName}</span>
            </summary>
            }
          >
            <div className="absolute right-0 z-10 pt-2"><div className="w-52 overflow-hidden rounded-lg border border-border bg-surface py-1 shadow-lg">
              <Link href="/me" className="block px-4 py-2 text-sm hover:bg-muted">{t("profile")}</Link>
              <Link href="/me/tournaments" className="block px-4 py-2 text-sm hover:bg-muted">{t("myTournaments")}</Link>
              <Link href="/me/settings" className="block px-4 py-2 text-sm hover:bg-muted">{t("settings")}</Link>
              {isAdmin(user) && (
                <Link href="/admin" className="block px-4 py-2 text-sm font-semibold hover:bg-muted">{t("admin")}</Link>
              )}
              <LogoutButton label={t("logout")} />
            </div></div>
          </HoverMenu>
        ) : (
          <div className="flex gap-2">
            <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("login")}</Link>
            <Link href="/register" className={buttonVariants({ size: "sm" })}>{t("register")}</Link>
          </div>
        )}
      </div>
      <nav aria-label="Main" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 pb-2 sm:hidden">
        <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("home")}</Link>
        <Link href="/tournaments" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("tournaments")}</Link>
        <Link href="/about" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("about")}</Link>
      </nav>
    </header>
  );
}
