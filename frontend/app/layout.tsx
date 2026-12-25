import type { Metadata } from "next";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { CommerceThemeProvider } from "@/components/commerce-theme";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "SubHub — Personal Subscription Ledger",
  description: "Self-hosted personal subscription ledger with multi-level reminders, import/export, offline quick-parse, and MCP.",
  icons: { icon: "/brand/subhub-mark.svg" },
};

const THEME_INIT_SCRIPT = `(function(){try{var q=new URLSearchParams(window.location.search).get("theme");var s=localStorage.getItem("subhub-oss:theme");var d=q==="dark"||q==="light"?q==="dark":s==="dark"||s==="light"?s==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;var r=document.documentElement;r.dataset.commerceSkin="subscription_store";r.dataset.commerceTheme=d?"dark":"light";r.dataset.submateTheme=d?"dark":"light";r.style.colorScheme=d?"dark":"light";}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <AntdRegistry>
          <I18nProvider>
            <CommerceThemeProvider>{children}</CommerceThemeProvider>
          </I18nProvider>
        </AntdRegistry>
      </body>
    </html>
  );
}
