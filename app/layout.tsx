import type { Metadata } from "next";
import "./globals.css";
import SignOutButton from "@/components/sign-out-button";

export const metadata: Metadata = {
  title: "INTERVIEWIQ | Placement Readiness Platform",
  description: "AI-powered interview practice and placement readiness for MBA colleges."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <SignOutButton />
      </body>
    </html>
  );
}
