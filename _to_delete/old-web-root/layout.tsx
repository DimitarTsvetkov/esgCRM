import type { ReactNode } from "react";

// Bulgarian is the default locale. next-intl routing (/bg, /en) arrives in step 0.5.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="bg">
      <body>{children}</body>
    </html>
  );
}
