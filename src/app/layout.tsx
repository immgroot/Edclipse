import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/Toast";

export const metadata: Metadata = {
  title: "VAULT LEARN — Private Learning Space",
  description: "Personal, secure learning management platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#09090b] text-[#f4f4f5] antialiased selection:bg-violet-600/30 selection:text-violet-200">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
