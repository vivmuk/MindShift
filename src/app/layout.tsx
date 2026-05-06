import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MindShift — AI-Powered CBT Thought Records",
  description: "Identify thinking traps and reshape your thoughts through guided CBT conversations.",
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}