"use client";
import { usePathname } from "next/navigation";
import { AppProvider, Icon, useApp, Wordmark } from "./ui";

function Nav() {
  const path = usePathname();
  const { me } = useApp();
  const dark = path === "/feed";
  const items = [
    { href: "/feed", icon: "home", label: "Home" },
    { href: "/explore", icon: "search", label: "Explore" },
    { href: "/create", icon: "plus", label: "Create", create: true },
    { href: "/campaigns", icon: "tag", label: "Campaigns" },
    { href: "/me", icon: "user", label: "Profile" },
  ];
  const extra = [
    me?.user.isAdvertiser && { href: "/business", icon: "chart", label: "Business" },
    me?.user.isCreator && { href: "/creator", icon: "spark", label: "Creator" },
    me && { href: "/wallet", icon: "wallet", label: "Wallet" },
    me && me.user.adminRole !== "NONE" && { href: "/admin", icon: "shield", label: "Admin" },
  ].filter(Boolean) as { href: string; icon: string; label: string }[];
  const on = (h: string) => (path === h || path.startsWith(h + "/") ? "page" : undefined);
  return (
    <nav className={`nav${dark ? " on-dark" : ""}`} aria-label="Main">
      <div className="side-brand" style={dark ? { color: "#fff" } : undefined}><Wordmark href="/feed" /></div>
      {items.map((i) => (
        <a key={i.href} href={i.href} aria-current={on(i.href)} className={i.create ? "create" : undefined}>
          {i.create ? <span className="plus"><Icon name="plus" size={20} /></span> : <Icon name={i.icon} />}
          <span className={i.create ? "create-label" : undefined}>{i.label}</span>
        </a>
      ))}
      <div className="desk-only" style={{ height: 1, background: dark ? "#2d2860" : "var(--border)", margin: "12px 14px" }} />
      {extra.map((i) => (
        <a key={i.href} href={i.href} aria-current={on(i.href)} className="desk-only"><Icon name={i.icon} /><span>{i.label}</span></a>
      ))}
    </nav>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <AppProvider>
      <style>{`.desk-only{display:none!important}@media(min-width:900px){.desk-only{display:flex!important}.nav .create-label{display:inline}}@media(max-width:899px){.nav .create-label{display:none}}`}</style>
      <div className="shell"><Nav />{children}</div>
    </AppProvider>
  );
}
