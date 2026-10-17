import React from "react";
import { CheckCircle2 } from "lucide-react";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";

export const RoadmapView: React.FC = () => {
  const phases = [
    {
      number: "PHASE D1",
      title: "Desktop Foundation + Local AI Studio",
      status: "COMPLETED & VERIFIED",
      isDone: true,
      badgeVariant: "success" as const,
      description: "Standalone Windows desktop application featuring Faster-Whisper neural transcription, CTranslate2 CUDA & CPU execution, and WebVTT/SRT export.",
      items: [
        "Tauri v2 + React 19 + TypeScript desktop shell",
        "NVIDIA RTX 5080 (Blackwell) CUDA acceleration verified",
        "AMD Ryzen 9 9950X3D multi-threaded CPU fallback verified",
        "PyAV native FFmpeg container decoding (MP4, MKV, MOV, WAV)",
        "Interactive cue editor with timestamp adjustments & search",
        "Zero-cloud offline processing guarantee",
      ],
    },
    {
      number: "PHASE D2",
      title: "Staff Authentication + Secure API Foundation",
      status: "COMPLETED & VERIFIED",
      isDone: true,
      badgeVariant: "success" as const,
      description: "Authoritative server connection via browser-based OAuth 2.0 PKCE. No raw staff passwords collected in desktop client.",
      items: [
        "Authorization Code + PKCE (RFC 7636) browser loopback flow",
        "Short-lived 15m access tokens & 30d rotating refresh tokens",
        "Server-enforced RBAC 4.0 capability resolution on live Postgres",
        "Trusted device fingerprinting & remote session kill switch",
        "Complete student privilege isolation gate",
      ],
    },
    {
      number: "PHASE D2.5",
      title: "Premium UI/UX Redesign + Design System",
      status: "COMPLETED & VERIFIED",
      isDone: true,
      badgeVariant: "success" as const,
      description: "Complete modern-classic desktop interface overhaul, design token system, dark/light theme equality, and domain-driven shell.",
      items: [
        "Collapsible sidebar navigation with HOME/CONTENT/MANAGEMENT/ADMIN/SYSTEM",
        "Dark, Light, and System theme synchronization",
        "Design tokens & reusable component library (Button, Badge, Card, Modal)",
        "Operational workspace dashboard (Overview & Activity)",
        "Accessibility focus rings, tabular numbers, and Windows scaling",
      ],
    },
    {
      number: "PHASE D3",
      title: "Curriculum + Bunny Stream Video Management",
      status: "COMPLETED & STABILIZED",
      isDone: true,
      badgeVariant: "success" as const,
      description: "Desktop curriculum manager, bulk subtitle detection, Bunny Stream captions sync, and Smart Course Importer without exposing cloud master credentials.",
      items: [
        "Desktop course curriculum organizer with real-time PostgreSQL status sync",
        "High-performance bulk subtitle endpoint (/api/desktop/curriculum/subtitles/bulk)",
        "Unified PostgreSQL TRANSCRIPT and Bunny Stream caption detection",
        "Smart Course Importer with automatic folder-to-section unwrap",
        "Automatic OAuth 2.0 PKCE token refresh on background requests",
      ],
    },
    {
      number: "PHASE D4",
      title: "Platform Administration Console",
      status: "NEXT MILESTONE",
      isDone: false,
      isCurrent: true,
      badgeVariant: "brand" as const,
      description: "Expanded desktop control center for platform administration strictly bounded by server RBAC 4.0.",
      items: [
        "Executive operational dashboard & analytics",
        "Student enrollment & progress management",
        "Memberships, tiers, and purchase reviews",
        "Support center ticket inbox & staff messaging",
      ],
    },
    {
      number: "PHASE D5",
      title: "Distributed Multi-Staff AI Worker Network",
      status: "FUTURE ARCHITECTURE",
      isDone: false,
      badgeVariant: "neutral" as const,
      description: "Opt-in distributed compute grid powered by staff workstations for platform-wide batch transcription.",
      items: [
        "Voluntary worker participation (manual activation default)",
        "Atomic Redis/Postgres job leases with 30s heartbeats",
        "Automated crash recovery & job reallocation",
        "Human-in-the-loop staff review queue before publishing",
      ],
    },
    {
      number: "PHASE D6",
      title: "Production Release & Code Signing Hardening",
      status: "FUTURE ARCHITECTURE",
      isDone: false,
      badgeVariant: "neutral" as const,
      description: "Packaging, EV code signing, and distribution hardening for production deployment.",
      items: [
        "Microsoft Authenticode Extended Validation (EV) signing",
        "Edclipse-signed auto-updater with rollback protection",
        "Software Bill of Materials (SBOM) generation",
        "SmartScreen reputation baseline establishment",
      ],
    },
  ];

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary">Product Delivery Roadmap</h1>
            <Badge variant="brand">Phases D1 — D6</Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Comprehensive phased delivery roadmap for expanding Edclipse 7.0 into a secure, companion Windows desktop system.
          </p>
        </div>
      </div>

      {/* Timeline List */}
      <div className="space-y-4">
        {phases.map((phase) => (
          <Card
            key={phase.number}
            className={`space-y-3 transition-all ${
              phase.isCurrent ? "border-brand shadow-sm shadow-brand/10 ring-1 ring-brand/30" : ""
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-bold text-brand">{phase.number}</span>
                <span className="text-content-muted">•</span>
                <h3 className="text-sm font-bold text-content-primary">{phase.title}</h3>
              </div>

              <Badge variant={phase.badgeVariant} dot={phase.isDone || phase.isCurrent}>
                {phase.status}
              </Badge>
            </div>

            <p className="text-xs text-content-secondary leading-relaxed">{phase.description}</p>

            <div className="pt-2 border-t border-border-subtle">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                {phase.items.map((item, iIdx) => (
                  <div key={iIdx} className="flex items-start gap-2">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        phase.isDone ? "text-emerald-500" : phase.isCurrent ? "text-brand" : "text-content-muted"
                      }`}
                    />
                    <span className="text-content-primary leading-tight">{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};
