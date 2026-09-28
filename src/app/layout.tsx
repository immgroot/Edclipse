import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/Toast";
import { SessionMonitor } from "@/components/SessionMonitor";

export const metadata: Metadata = {
  title: "Edclipse — Premium learning. Within reach.",
  description: "Edclipse is a private, modern learning platform designed to make high-quality learning accessible.",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

import { FloatingSupportWidget } from "@/components/support/FloatingSupportWidget";
import { ThemeProvider } from "@/components/theme/ThemeProvider";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen bg-[#09090b] text-[#f4f4f5] antialiased selection:bg-violet-600/30 selection:text-violet-200 overflow-x-hidden">
        <ThemeProvider>
          <ToastProvider>
            <SessionMonitor />
            {children}
            <FloatingSupportWidget />
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

