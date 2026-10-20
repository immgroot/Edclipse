import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/Toast";
import { SessionMonitor } from "@/components/SessionMonitor";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://edclipse.com"),
  title: "Edclipse — Premium learning. Within reach.",
  description: "Edclipse is a private, modern learning platform designed to make high-quality learning accessible.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", type: "image/png", sizes: "32x32" },
      { url: "/favicon-16x16.png", type: "image/png", sizes: "16x16" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  manifest: "/site.webmanifest",
  openGraph: {
    title: "Edclipse — Sovereign Learning Platform",
    description: "Private, modern, high-quality learning platform with offline-first AI studio.",
    images: [
      {
        url: "/brand/edclipse-og-preview.png",
        width: 1200,
        height: 630,
        alt: "Edclipse — Official Horizon E Branding",
      },
    ],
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
    <html lang="en" className="dark" style={{ colorScheme: "dark" }} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){
  try {
    var stored = localStorage.getItem('edclipse_theme');
    var isDark = stored === 'dark' || (!stored && window.matchMedia('(prefers-color-scheme: dark)').matches) || (stored === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var doc = document.documentElement;
    if (isDark) {
      doc.classList.add('dark');
      doc.classList.remove('light');
      doc.style.colorScheme = 'dark';
    } else {
      doc.classList.remove('dark');
      doc.classList.add('light');
      doc.style.colorScheme = 'light';
    }
  } catch (e) {}
})();`,
          }}
        />
      </head>
      <body className="min-h-screen antialiased selection:bg-violet-600/30 selection:text-violet-200 overflow-x-hidden bg-[#f9f8f6] text-stone-900 dark:bg-[#09090d] dark:text-zinc-100">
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

