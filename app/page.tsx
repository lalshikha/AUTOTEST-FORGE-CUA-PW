import type { Metadata } from "next";
import { UrlInputForm } from "@/components/forms/url-input-form";

export const metadata: Metadata = {
  title: "AutoTestForge-CUA Playwright Generator",
  description: "Generate public-site Playwright scenarios with CUA-assisted workflow.",
};

export default function HomePage() {
  return <UrlInputForm />;
}