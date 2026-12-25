import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ConfirmationProvider } from "@/components/confirmation";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Club Wars 2027", template: "%s | Club Wars 2027" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>
        <ConfirmationProvider>{children}</ConfirmationProvider>
      </body>
    </html>
  );
}
