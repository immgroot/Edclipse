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
import { SessionProvider } from "@/components/auth/SessionContext";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var theme = localStorage.getItem('edclipse_theme') || 'dark';
                var active = theme;
                if (theme === 'system') {
                  active = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                }
                var root = document.documentElement;
                if (active === 'light') {
                  root.classList.add('light');
                  root.classList.remove('dark');
                } else {
                  root.classList.add('dark');
                  root.classList.remove('light');
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="min-h-screen antialiased selection:bg-violet-600/30 selection:text-violet-200 overflow-x-hidden">
        <ThemeProvider>
          <SessionProvider>
            <ToastProvider>
              <SessionMonitor />
              {children}
              <FloatingSupportWidget />
            </ToastProvider>
          </SessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

