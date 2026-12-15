import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "YHills CRM · Student Leads",
  description: "Student lead management and follow-up workspace for YHills.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
