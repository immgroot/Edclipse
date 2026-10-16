import React from "react";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { Button } from "./Button";
import { Badge } from "./Badge";

export interface PermissionDeniedStateProps {
  requiredCapability: string;
  moduleName?: string;
  onBack?: () => void;
  className?: string;
}

const CAPABILITY_METADATA: Record<string, { title: string; category: string; description: string }> = {
  "content.curriculum.view": {
    title: "Curriculum Read & Inspection Authority",
    category: "Course Curriculum",
    description: "Allows browsing and inspecting courses, sections, lectures, and linked media assets.",
  },
  "content.curriculum.mutate": {
    title: "Curriculum Authoring & Mutation Authority",
    category: "Course Curriculum",
    description: "Allows creating, updating, reordering, and deleting course sections and lectures.",
  },
  "content.curriculum.video.browse": {
    title: "Media Gateway & Video Library Browse Authority",
    category: "Media Library",
    description: "Allows browsing Bunny Stream video assets, playback previews, and transcoding details.",
  },
  "content.curriculum.video.upload": {
    title: "Direct Video Ingestion & Transcode Authority",
    category: "Media Library",
    description: "Allows uploading new high-bitrate video files to Bunny Stream via TUS or direct transfer.",
  },
  "content.workspace.view": {
    title: "Course Workspace & Unified Asset Access",
    category: "Workspace",
    description: "Allows viewing course folder hierarchies, resource attachments, and unified asset trees.",
  },
  "content.workspace.mutate": {
    title: "Course Workspace Organization Authority",
    category: "Workspace",
    description: "Allows creating workspace folders, moving files, and uploading attachments.",
  },
  "security.audit.view": {
    title: "Security & Immutable Audit Trail Access",
    category: "Platform Security",
    description: "Allows inspecting immutable administrative event logs and permission mutation histories.",
  },
  "users.directory.view": {
    title: "Student & Staff Directory Access",
    category: "User Directory",
    description: "Allows viewing enrolled student profiles, attendance metrics, and staff directories.",
  },
  "commerce.payments.view": {
    title: "Commerce & Financial Ledger Access",
    category: "Commerce",
    description: "Allows inspecting transaction receipts, subscription states, and payment records.",
  },
};

export const PermissionDeniedState: React.FC<PermissionDeniedStateProps> = ({
  requiredCapability,
  moduleName = "Protected Administrative Module",
  onBack,
  className = "",
}) => {
  const meta = CAPABILITY_METADATA[requiredCapability] || {
    title: requiredCapability.split(".").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "),
    category: "Administrative Authority",
    description: `Requires assigned permission "${requiredCapability}" in your account profile.`,
  };

  return (
    <div
      className={`p-8 rounded-2xl bg-surface border border-rose-500/30 text-center flex flex-col items-center justify-center max-w-lg mx-auto shadow-sm ${className}`}
    >
      <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mb-3.5 shadow-xs">
        <ShieldAlert className="w-6 h-6" />
      </div>

      <h3 className="text-base font-bold text-content-primary mb-1">
        {meta.title}
      </h3>

      <div className="inline-block mb-3">
        <Badge variant="neutral" size="sm">
          {meta.category}
        </Badge>
      </div>

      <p className="text-xs text-content-secondary leading-relaxed mb-4 max-w-md">
        Access to <strong className="text-content-primary">{moduleName}</strong> is locked by the Edclipse 7.0 RBAC 4.0 security engine. {meta.description}
      </p>

      <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-base text-left w-full mb-5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-content-secondary">Technical Capability Key:</span>
          <Badge variant="danger" dot>
            ENFORCED
          </Badge>
        </div>
        <p className="font-mono text-xs text-rose-500 dark:text-rose-400 bg-surface-subtle p-2 rounded-lg break-all">
          {requiredCapability}
        </p>
      </div>

      {onBack && (
        <Button variant="secondary" size="sm" onClick={onBack} leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}>
          Return to Overview
        </Button>
      )}
    </div>
  );
};
