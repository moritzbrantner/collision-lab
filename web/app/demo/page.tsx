import type { Metadata } from "next";

import { Playground } from "../../components/playground";

export const metadata: Metadata = { title: "Playground", alternates: { canonical: "/" } };

/** The playground lives on the start page. This address stays for existing links. */
export default function DemoPage() {
  return <Playground />;
}
