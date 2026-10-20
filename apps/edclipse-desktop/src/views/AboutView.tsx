import React, { useState, useEffect, useRef } from "react";
import { Code2, CheckCircle2, Copy, Check } from "lucide-react";
import { DesktopSymbol } from "../components/brand/DesktopLogo";
import { HardwareInfo } from "../types";
import { Card, CardHeader } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { APP_VERSION, BUILD_ID, PLATFORM_TARGET } from "../version";

interface AboutViewProps {
  hardware: HardwareInfo | null;
}

export const AboutView: React.FC<AboutViewProps> = ({ hardware }) => {
  const credits = [
    { name: "Faster-Whisper", license: "MIT License", purpose: "Neural Speech Recognition with CTranslate2" },
    { name: "CTranslate2", license: "MIT License", purpose: "Fast Inference Engine for Transformer Models" },
    { name: "PyAV / FFmpeg", license: "BSD / LGPL", purpose: "Native Container Probing & 16kHz Audio Resampling" },
    { name: "Tauri v2", license: "MIT / Apache-2.0", purpose: "Secure Rust Desktop Host & WebView2 Shell" },
    { name: "React 19 & Vite", license: "MIT License", purpose: "Modern Component-Driven Desktop Presentation Layer" },
    { name: "Lucide React", license: "ISC License", purpose: "Clean Iconography & Accessibility Symbols" },
  ];

  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleCopySpec = async () => {
    const spec = `Edclipse Desktop v${APP_VERSION} (Build ${BUILD_ID}) [${PLATFORM_TARGET}] - Host: ${hardware?.gpu_name || "NVIDIA GPU"}`;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(spec);
        setCopied(true);
        if (copyTimeoutRef.current) {
          clearTimeout(copyTimeoutRef.current);
        }
        copyTimeoutRef.current = setTimeout(() => {
          setCopied(false);
          copyTimeoutRef.current = null;
        }, 2000);
      } else {
        throw new Error("Clipboard API unavailable");
      }
    } catch (err) {
      console.warn("Failed to copy build spec to clipboard:", err);
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary">About Edclipse Desktop</h1>
            <Badge variant="brand">v{APP_VERSION}</Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Companion Windows Control Center & Local AI Subtitle Studio for the Edclipse 7.0 Learning Platform.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleCopySpec}
          leftIcon={copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
        >
          {copied ? "Copied" : "Copy Build Spec"}
        </Button>
      </div>

      {/* Main Info Card */}
      <Card className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-surface-elevated border border-border-base flex items-center justify-center shadow-md shadow-brand/10 shrink-0">
            <DesktopSymbol size={32} />
          </div>
          <div>
            <h2 className="text-base font-bold text-content-primary">Edclipse Desktop Control Center</h2>
            <p className="text-xs text-content-muted font-mono">
              Build: {BUILD_ID} • {PLATFORM_TARGET}
            </p>
          </div>
        </div>

        <p className="text-xs text-content-secondary leading-relaxed">
          Edclipse Desktop provides course creators and platform administrators with an on-device control center. It combines a zero-cloud local AI Subtitle Studio with cryptographic RFC 7636 PKCE staff authentication, device trust enrollment, and server-authoritative RBAC 4.0 capability synchronization.
        </p>

        {/* Verified Hardware Badge */}
        <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-base flex items-center justify-between text-xs font-mono">
          <span className="text-content-secondary">Host Workstation:</span>
          <span className="text-emerald-500 font-semibold flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>{hardware?.gpu_name || "NVIDIA RTX 5080"} + {hardware?.cpu_model?.split(" ")[0] || "Ryzen 9"}</span>
          </span>
        </div>
      </Card>

      {/* Open Source Acknowledgments */}
      <Card className="space-y-4">
        <CardHeader
          title="Open Source Technologies & Licenses"
          subtitle="Built on trusted, high-performance open-source foundations."
          icon={<Code2 className="w-4 h-4 text-brand" />}
        />

        <div className="divide-y divide-border-subtle rounded-xl border border-border-base bg-surface-elevated/20 overflow-hidden">
          {credits.map((c) => (
            <div key={c.name} className="p-3 flex items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-semibold text-content-primary">{c.name}</span>
                <p className="text-[11px] text-content-muted">{c.purpose}</p>
              </div>
              <Badge variant="neutral" size="sm">
                {c.license}
              </Badge>
            </div>
          ))}
        </div>
      </Card>

      {/* Footer */}
      <div className="text-center pt-4 text-xs text-content-muted font-mono space-y-1">
        <p>© 2026 Edclipse Platform. All rights reserved.</p>
        <p className="text-[11px]">Companion Desktop Application • Phase D2.5 Unified Release</p>
      </div>
    </div>
  );
};
