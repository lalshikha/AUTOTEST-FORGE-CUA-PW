import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AutoTest Forge - CUA Playwright Generator",
  description: "Generate and run no-login Playwright scenarios from a public URL.",
  applicationName: "AutoTest Forge",
  metadataBase: new URL("http://localhost:3000")
};

type RootLayoutProps = Readonly<{
  children: React.ReactNode;
}>;

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}