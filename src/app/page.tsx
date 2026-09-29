import React from "react";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { DiscoveryStorefront } from "@/components/home/DiscoveryStorefront";
import { getAuthoritativeHomepageConfig } from "@/lib/homepage-config";

export const dynamic = "force-dynamic";

export default async function DiscoveryHomePage() {
  const session = await getSession();
  const homepageConfig = await getAuthoritativeHomepageConfig();

  return (
    <div className="min-h-screen flex flex-col bg-[#09090b]">
      <Navbar user={session} />
      <main className="flex-1 max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8">
        <DiscoveryStorefront user={session} config={homepageConfig} />
      </main>
      <Footer />
    </div>
  );
}
