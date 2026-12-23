import { showcaseThemeScript } from "@moritzbrantner/ui/server";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { SiteFrame } from "../components/site-frame";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Collision Lab", template: "%s | Collision Lab" },
  description:
    "Collision detection step by step, with moving scenes, exact work counts and small games.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: showcaseThemeScript }} />
      </head>
      <body>
        <SiteFrame>{children}</SiteFrame>
      </body>
    </html>
  );
}
