import React from "react";
import {
  Zap,
  Cpu,
  RefreshCw,
  Info,
} from "lucide-react";
import { HardwareInfo } from "../types";
import { Card, CardHeader } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";

interface HardwareStatusViewProps {
  hardware: HardwareInfo | null;
  onRefreshHardware: () => void;
  isRefreshing: boolean;
}

export const HardwareStatusView: React.FC<HardwareStatusViewProps> = ({
  hardware,
  onRefreshHardware,
  isRefreshing,
}) => {
  const hasGpuHardware = Boolean(hardware?.gpu_detected);
  const isGpuVerified = Boolean(hasGpuHardware && hardware?.gpu_verified);
  const isGpu = isGpuVerified;
  const vramTotalMb = hardware?.gpu_vram_total_mb || 0;
  const vramFreeMb = hardware?.gpu_vram_free_mb || 0;
  const vramUsedMb = vramTotalMb > vramFreeMb ? vramTotalMb - vramFreeMb : 0;
  const vramPct = vramTotalMb > 0 ? Math.round((vramUsedMb / vramTotalMb) * 100) : 0;

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary">Hardware & Workstation Telemetry</h1>
            <Badge variant={isGpu ? "success" : hasGpuHardware ? "warning" : "neutral"} dot>
              {isGpu ? "Live Verified (CUDA)" : hasGpuHardware ? "GPU Detected (Unverified)" : "CPU Fallback Active"}
            </Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Real-time inspection of host CPU, NVIDIA GPU accelerators, CUDA runtimes, and CTranslate2 precision capabilities.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={onRefreshHardware}
          isLoading={isRefreshing}
          leftIcon={<RefreshCw className="w-3.5 h-3.5 text-brand" />}
        >
          Refresh Telemetry
        </Button>
      </div>

      {/* 3-Tier Hardware Verification Contract Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Tier 1: Detection */}
        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-content-secondary uppercase tracking-wider">
              1. Hardware Detection
            </span>
            <Badge variant={isGpu ? "success" : hasGpuHardware ? "warning" : "neutral"}>
              {isGpu ? "VERIFIED" : hasGpuHardware ? "UNVERIFIED" : "CPU ONLY"}
            </Badge>
          </div>
          <p className="text-sm font-bold text-content-primary truncate">
            {isGpu
              ? hardware?.gpu_name || "NVIDIA GPU Detected"
              : hasGpuHardware
              ? `${hardware?.gpu_name || "NVIDIA GPU"} (Verification Pending)`
              : "No Dedicated GPU"}
          </p>
          <p className="text-xs text-content-secondary leading-relaxed">
            {isGpu
              ? `Hardware detected in PCI bus. ${(vramTotalMb / 1024).toFixed(1)} GB VRAM confirmed.`
              : hasGpuHardware
              ? "NVIDIA hardware detected on PCI bus; CUDA accelerator verification pending or unverified."
              : "Host processor detected. Speech-to-text inference runs in multi-threaded CPU mode."}
          </p>
        </Card>

        {/* Tier 2: Runtime Compatibility */}
        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-content-secondary uppercase tracking-wider">
              2. Runtime Compatibility
            </span>
            <Badge variant={isGpu ? "success" : "info"}>
              {isGpu ? "COMPATIBLE" : "CPU THREADS"}
            </Badge>
          </div>
          <p className="text-sm font-bold text-content-primary truncate">
            {isGpu
              ? `CUDA ${hardware?.gpu_cuda_version || "Runtime"}`
              : hardware
              ? `${hardware.cpu_logical_cores} Execution Threads`
              : "Probing CPU Threads..."}
          </p>
          <p className="text-xs text-content-secondary leading-relaxed">
            {isGpu
              ? `Driver ${hardware?.gpu_driver_version || "Active"} loaded. Dynamic DLL paths registered in CTranslate2.`
              : "Python virtualenv runtime and CTranslate2 CPU engine active with zero cloud dependencies."}
          </p>
        </Card>

        {/* Tier 3: Execution Verified */}
        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-content-secondary uppercase tracking-wider">
              3. Inference Execution
            </span>
            <Badge variant={!hardware ? "neutral" : isGpu ? "success" : hasGpuHardware ? "warning" : "success"}>
              {!hardware ? "PROBING" : isGpu ? "READY" : hasGpuHardware ? "PENDING" : "CPU READY"}
            </Badge>
          </div>
          <p className="text-sm font-bold text-content-primary truncate">
            {!hardware
              ? "Probing Inference Execution..."
              : isGpu
              ? "Real GPU Execution Confirmed"
              : hasGpuHardware
              ? "GPU Verification Required"
              : "Host CPU Inference Confirmed"}
          </p>
          <p className="text-xs text-content-secondary leading-relaxed">
            {!hardware
              ? "Querying system execution runtimes and precision capabilities..."
              : isGpu
              ? `Verified CUDA ${hardware?.supported_cuda_types?.join(", ") || "float16"} operations with zero cloud fees.`
              : hasGpuHardware
              ? "Dedicated GPU was detected but CUDA verification is incomplete. Probing hardware..."
              : `Verified ${hardware?.supported_cpu_types?.join(", ") || "CPU"} operations with zero cloud fees.`}
          </p>
        </Card>
      </div>

      {/* Two Column Specs: GPU Details & CPU Details */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* NVIDIA GPU Diagnostics */}
        <Card className="space-y-4">
          <CardHeader
            title="NVIDIA Dedicated Accelerator"
            subtitle={isGpu ? "CUDA Neural Acceleration Engine" : hasGpuHardware ? "Hardware detected (verification pending)" : "Optional hardware accelerator"}
            icon={<Zap className={`w-4 h-4 ${isGpu ? "text-emerald-500" : hasGpuHardware ? "text-amber-500" : "text-content-muted"}`} />}
            action={
              <Badge variant={isGpu ? "success" : hasGpuHardware ? "warning" : "neutral"}>
                {isGpu ? "CUDA Ready" : hasGpuHardware ? "Verification Pending" : "Not Detected"}
              </Badge>
            }
          />

          {isGpu ? (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between py-2 border-b border-border-subtle text-xs">
                <span className="text-content-secondary">GPU Device Name</span>
                <span className="font-semibold text-content-primary">{hardware?.gpu_name}</span>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-border-subtle text-xs">
                <span className="text-content-secondary">Driver Version</span>
                <span className="font-mono text-content-primary">{hardware?.gpu_driver_version || "N/A"}</span>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-border-subtle text-xs">
                <span className="text-content-secondary">CUDA Version</span>
                <span className="font-mono text-content-primary">{hardware?.gpu_cuda_version || "N/A"}</span>
              </div>

              <div className="py-2 border-b border-border-subtle space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-content-secondary">VRAM Utilization</span>
                  <span className="font-mono text-content-primary">
                    {(vramUsedMb / 1024).toFixed(1)} GB / {(vramTotalMb / 1024).toFixed(1)} GB ({vramPct}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-surface-elevated overflow-hidden border border-border-base">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${Math.min(vramPct, 100)}%` }}
                  />
                </div>
              </div>

              <div className="pt-2">
                <div className="p-3 rounded-xl bg-surface-elevated border border-border-base flex items-center justify-between text-xs font-mono">
                  <span className="text-content-secondary">Supported Precision:</span>
                  <span className="text-emerald-500 font-bold">
                    {hardware?.supported_cuda_types.join(", ") || "float16, int8_float16"}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-6 text-center space-y-3 bg-surface-elevated/40 rounded-xl border border-border-base">
              <div className={`w-10 h-10 rounded-full ${hasGpuHardware ? "bg-amber-500/10 text-amber-500" : "bg-surface-elevated text-content-muted"} flex items-center justify-center mx-auto`}>
                <Info className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-content-primary">
                  {hasGpuHardware ? "GPU Detected — Verification Pending" : "CPU Inference Mode Active"}
                </h4>
                <p className="text-[11px] text-content-secondary max-w-sm mx-auto leading-relaxed">
                  {hasGpuHardware
                    ? "NVIDIA GPU hardware was detected on this workstation, but CUDA runtime verification was not confirmed. Inference is executing on host CPU."
                    : "No NVIDIA GPU was detected on this workstation. Faster-Whisper automatically executes on your host CPU using multi-threaded int8 quantization."}
                </p>
              </div>
            </div>
          )}
        </Card>

        {/* Host Processor Diagnostics */}
        <Card className="space-y-4">
          <CardHeader
            title="Host Central Processor (CPU)"
            subtitle="Multi-threaded Local Inference Engine"
            icon={<Cpu className="w-4 h-4 text-brand" />}
            action={<Badge variant="brand">Active</Badge>}
          />

          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between py-2 border-b border-border-subtle text-xs">
              <span className="text-content-secondary">CPU Model</span>
              <span className="font-semibold text-content-primary truncate max-w-[280px]">
                {hardware ? hardware.cpu_model || "Host Processor" : "Probing processor..."}
              </span>
            </div>

            <div className="flex items-center justify-between py-2 border-b border-border-subtle text-xs">
              <span className="text-content-secondary">Logical Execution Threads</span>
              <span className="font-mono text-content-primary font-bold">
                {hardware ? `${hardware.cpu_logical_cores} Threads` : "Probing..."}
              </span>
            </div>

            <div className="flex items-center justify-between py-2 border-b border-border-subtle text-xs">
              <span className="text-content-secondary">Python Virtualenv Runtime</span>
              <span className="font-mono text-content-primary">
                {hardware?.python_version || (hardware ? "Unknown" : "Probing...")}
              </span>
            </div>

            <div className="flex items-center justify-between py-2 border-b border-border-subtle text-xs">
              <span className="text-content-secondary">CTranslate2 Engine Version</span>
              <span className="font-mono text-content-primary">
                {hardware?.ctranslate2_version || (hardware ? "Unknown" : "Probing...")}
              </span>
            </div>

            <div className="pt-2">
              <div className="p-3 rounded-xl bg-surface-elevated border border-border-base flex items-center justify-between text-xs font-mono">
                <span className="text-content-secondary">CPU Compute Types:</span>
                <span className="text-brand font-bold">
                  {hardware?.supported_cpu_types?.length
                    ? hardware.supported_cpu_types.join(", ")
                    : hardware
                    ? "int8"
                    : "Probing..."}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
