import React from "react";
import { HardDrive, RefreshCw } from "lucide-react";
import { WhisperModelItem } from "../types";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";

interface ModelManagerViewProps {
  models: WhisperModelItem[];
  onRefreshModels: () => void;
  isRefreshing: boolean;
}

export const ModelManagerView: React.FC<ModelManagerViewProps> = ({
  models,
  onRefreshModels,
  isRefreshing,
}) => {
  const totalDiskMb = models.reduce((acc, m) => acc + (m.actual_size_mb || 0), 0);

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary">Neural Model Manager</h1>
            <Badge variant="brand">
              Faster-Whisper / CTranslate2
            </Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Inspect, manage, and verify quantized neural speech-to-text models stored on your local workstation.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={onRefreshModels}
          isLoading={isRefreshing}
          leftIcon={<RefreshCw className="w-3.5 h-3.5 text-brand" />}
        >
          Refresh Cache Inventory
        </Button>
      </div>

      {/* Disk Usage Overview Banner */}
      <Card variant="subtle" className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-content-primary">Local Model Cache Footprint</p>
            <p className="text-[11px] text-content-muted font-mono">
              Directory: apps/edclipse-desktop/sidecar/models
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-sm font-bold text-content-primary font-mono tabular-nums">{totalDiskMb.toFixed(1)} MB</p>
          <p className="text-[10px] text-emerald-500 font-mono">Zero Cloud Leakage</p>
        </div>
      </Card>

      {/* Models Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {models.map((m) => (
          <Card
            key={m.name}
            className={`space-y-3.5 transition-all ${
              m.is_installed ? "border-brand/40 shadow-xs" : "opacity-80"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-mono uppercase font-bold text-brand">
                  Quantized Variant
                </span>
                <h3 className="text-base font-bold text-content-primary tracking-tight uppercase">
                  {m.name}
                </h3>
              </div>

              <Badge variant={m.is_installed ? "success" : "neutral"} dot={m.is_installed}>
                {m.is_installed ? "Installed" : "Not Downloaded"}
              </Badge>
            </div>

            <p className="text-xs text-content-secondary min-h-[36px] leading-relaxed">
              {m.description}
            </p>

            <div className="space-y-1.5 pt-2 border-t border-border-subtle text-[11px] font-mono">
              <div className="flex items-center justify-between text-content-secondary">
                <span>Model Size:</span>
                <span className="text-content-primary font-semibold tabular-nums">{m.size_mb} MB</span>
              </div>
              <div className="flex items-center justify-between text-content-secondary">
                <span>VRAM Footprint:</span>
                <span className="text-content-primary font-semibold tabular-nums">{m.vram_req_mb} MB</span>
              </div>
              <div className="flex items-center justify-between text-content-secondary">
                <span>Relative Speed:</span>
                <span className="text-brand font-semibold">{m.speed}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};
