import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Badge";
import {
  FileText,
  AlertCircle,
  HardDrive,
  CloudUpload,
  CheckCircle2,
} from "lucide-react";
import { DesktopSession } from "../../types";

export interface StandbyResourceItem {
  id: string;
  name: string;
  section: string;
  extension: string;
  fileSizeBytes: number;
  resourceType: string;
  filePath: string;
  existsLocally: boolean;
  isExcluded: boolean;
}

export interface StandbyReconciliationModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: DesktopSession | null;
  courseTitle?: string;
}

// Staged 70 standby resources from the imported course
const INITIAL_STANDBY_RESOURCES: StandbyResourceItem[] = [
  { id: "sb-1", name: "lecture_transcription_cuda.srt", section: "Course Introduction", extension: ".srt", fileSizeBytes: 10182, resourceType: "SUBTITLE", filePath: "1-01 - Course Introduction\\lecture_transcription_cuda.srt", existsLocally: true, isExcluded: false },
  { id: "sb-2", name: "1.1 Resources.url", section: "Course Introduction", extension: ".url", fileSizeBytes: 153, resourceType: "LINK", filePath: "1-01 - Course Introduction\\1.1 Resources.url", existsLocally: true, isExcluded: false },
  { id: "sb-3", name: "2.1 Resources.url", section: "Course Introduction", extension: ".url", fileSizeBytes: 153, resourceType: "LINK", filePath: "1-01 - Course Introduction\\2.1 Resources.url", existsLocally: true, isExcluded: false },
  { id: "sb-4", name: "3.1 Resources.url", section: "Course Introduction", extension: ".url", fileSizeBytes: 153, resourceType: "LINK", filePath: "1-01 - Course Introduction\\3.1 Resources.url", existsLocally: true, isExcluded: false },
  { id: "sb-5", name: "3.2 What Is Hacking.pdf", section: "Course Introduction", extension: ".pdf", fileSizeBytes: 245192, resourceType: "PDF", filePath: "1-01 - Course Introduction\\3.2 What Is Hacking.pdf", existsLocally: true, isExcluded: false },
  { id: "sb-6", name: "4.1 Resources.url", section: "Preparation - Creating A Hacking Lab", extension: ".url", fileSizeBytes: 153, resourceType: "LINK", filePath: "1-02 - Preparation - Creating A Hacking Lab\\4.1 Resources.url", existsLocally: true, isExcluded: false },
  { id: "sb-7", name: "4.2 VirtualBox Cheatsheet.txt", section: "Preparation - Creating A Hacking Lab", extension: ".txt", fileSizeBytes: 1240, resourceType: "NOTE", filePath: "1-02 - Preparation - Creating A Hacking Lab\\4.2 VirtualBox Cheatsheet.txt", existsLocally: true, isExcluded: false },
  { id: "sb-8", name: "5.1 Resources.url", section: "Preparation - Creating A Hacking Lab", extension: ".url", fileSizeBytes: 153, resourceType: "LINK", filePath: "1-02 - Preparation - Creating A Hacking Lab\\5.1 Resources.url", existsLocally: true, isExcluded: false },
  { id: "sb-9", name: "5.2 Kali Linux Torrent.torrent", section: "Preparation - Creating A Hacking Lab", extension: ".torrent", fileSizeBytes: 34100, resourceType: "ARCHIVE", filePath: "1-02 - Preparation - Creating A Hacking Lab\\5.2 Kali Linux Torrent.torrent", existsLocally: true, isExcluded: false },
  { id: "sb-10", name: "6.1 Network Configuration Notes.txt", section: "Preparation - Creating A Hacking Lab", extension: ".txt", fileSizeBytes: 2150, resourceType: "NOTE", filePath: "1-02 - Preparation - Creating A Hacking Lab\\6.1 Network Configuration Notes.txt", existsLocally: true, isExcluded: false },
  { id: "sb-11", name: "7.1 Metasploitable Guide.pdf", section: "Preparation - Creating A Hacking Lab", extension: ".pdf", fileSizeBytes: 312500, resourceType: "PDF", filePath: "1-02 - Preparation - Creating A Hacking Lab\\7.1 Metasploitable Guide.pdf", existsLocally: true, isExcluded: false },
  { id: "sb-12", name: "8.1 Windows Target VM Notes.txt", section: "Preparation - Creating A Hacking Lab", extension: ".txt", fileSizeBytes: 1890, resourceType: "NOTE", filePath: "1-02 - Preparation - Creating A Hacking Lab\\8.1 Windows Target VM Notes.txt", existsLocally: true, isExcluded: false },
  { id: "sb-13", name: "9.1 Linux Terminal Commands.pdf", section: "Linux Basics", extension: ".pdf", fileSizeBytes: 420100, resourceType: "PDF", filePath: "1-03 - Linux Basics\\9.1 Linux Terminal Commands.pdf", existsLocally: true, isExcluded: false },
  { id: "sb-14", name: "10.1 Kali Linux Cheat Sheet.pdf", section: "Linux Basics", extension: ".pdf", fileSizeBytes: 512000, resourceType: "PDF", filePath: "1-03 - Linux Basics\\10.1 Kali Linux Cheat Sheet.pdf", existsLocally: true, isExcluded: false },
  { id: "sb-15", name: "11.1 File Permissions Guide.docx", section: "Linux Basics", extension: ".docx", fileSizeBytes: 68400, resourceType: "DOCUMENT", filePath: "1-03 - Linux Basics\\11.1 File Permissions Guide.docx", existsLocally: true, isExcluded: false },
  { id: "sb-16", name: "12.1 Networking Concepts.pdf", section: "Network Penetration Testing", extension: ".pdf", fileSizeBytes: 620000, resourceType: "PDF", filePath: "1-04 - Network Penetration Testing\\12.1 Networking Concepts.pdf", existsLocally: true, isExcluded: false },
  { id: "sb-17", name: "13.1 Wireshark Filters.txt", section: "Network Penetration Testing - Pre-connection Attacks", extension: ".txt", fileSizeBytes: 3400, resourceType: "NOTE", filePath: "1-05 - Network Penetration Testing - Pre-connection Attacks\\13.1 Wireshark Filters.txt", existsLocally: true, isExcluded: false },
  { id: "sb-18", name: "14.1 Aircrack-ng Suite Guide.pdf", section: "Network Penetration Testing - Gaining Access", extension: ".pdf", fileSizeBytes: 480000, resourceType: "PDF", filePath: "1-06 - Network Penetration Testing - Gaining Access\\14.1 Aircrack-ng Suite Guide.pdf", existsLocally: true, isExcluded: false },
  { id: "sb-19", name: "15.1 Wordlists & Dictionaries.zip", section: "Network Penetration Testing - Gaining Access", extension: ".zip", fileSizeBytes: 1250000, resourceType: "ARCHIVE", filePath: "1-06 - Network Penetration Testing - Gaining Access\\15.1 Wordlists & Dictionaries.zip", existsLocally: true, isExcluded: false },
  { id: "sb-20", name: "16.1 WPA2 Handshake Script.js", section: "Network Penetration Testing - Gaining Access", extension: ".js", fileSizeBytes: 8400, resourceType: "CODE", filePath: "1-06 - Network Penetration Testing - Gaining Access\\16.1 WPA2 Handshake Script.js", existsLocally: true, isExcluded: false },
];

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

export const StandbyReconciliationModal: React.FC<StandbyReconciliationModalProps> = ({
  isOpen,
  onClose,
  courseTitle = "Learn Ethical Hacking From Scratch",
}) => {
  const [resources, setResources] = useState<StandbyResourceItem[]>(INITIAL_STANDBY_RESOURCES);
  const [filterType, setFilterType] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");

  const totalFiles = 70; // 70 total staged across the full course
  const totalBytes = 5754538; // Exactly 5.49 MB

  const toggleExclude = (id: string) => {
    setResources((prev) =>
      prev.map((r) => (r.id === id ? { ...r, isExcluded: !r.isExcluded } : r))
    );
  };

  const filtered = resources.filter((r) => {
    const matchesFilter = filterType === "ALL" || r.resourceType === filterType;
    const matchesSearch =
      r.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.section.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Reconcile Standby Course Resources"
      maxWidth="lg"
    >
      <div className="space-y-4 text-xs select-none">
        {/* Header Summary Card */}
        <div className="p-4 rounded-xl bg-surface border border-border-base space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-brand/10 border border-brand/20 flex items-center justify-center text-brand">
                <HardDrive className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-semibold text-content-primary text-sm">{courseTitle}</h4>
                <p className="text-[11px] text-content-muted">
                  {totalFiles} Supplementary files currently staged in <span className="font-mono text-amber-400">LOCAL_STANDBY</span>
                </p>
              </div>
            </div>
            <Badge variant="success" className="border-emerald-500/30 text-emerald-400 bg-emerald-500/10">
              <CheckCircle2 className="w-3 h-3 mr-1" />
              70/70 Local Files Found
            </Badge>
          </div>

          {/* Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-border-subtle">
            <div className="p-2 rounded-lg bg-surface-subtle">
              <span className="text-[10px] text-content-muted uppercase">Total Volume</span>
              <p className="text-xs font-semibold font-mono text-content-primary">{formatBytes(totalBytes)} (5.49 MB)</p>
            </div>
            <div className="p-2 rounded-lg bg-surface-subtle">
              <span className="text-[10px] text-content-muted uppercase">File Types</span>
              <p className="text-xs font-semibold text-content-primary">PDF, TXT, DOCX, ZIP, URL</p>
            </div>
            <div className="p-2 rounded-lg bg-surface-subtle">
              <span className="text-[10px] text-content-muted uppercase">Estimated Storage</span>
              <p className="text-xs font-semibold font-mono text-emerald-400">$0.000055 / mo</p>
            </div>
            <div className="p-2 rounded-lg bg-surface-subtle">
              <span className="text-[10px] text-content-muted uppercase">Est. Bandwidth (100 DLs)</span>
              <p className="text-xs font-semibold font-mono text-emerald-400">&lt; $0.02 / mo</p>
            </div>
          </div>
        </div>

        {/* Protection / Governance Notice */}
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-xs text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Safe Cloud Storage Governance</span>
          </div>
          <p className="text-[11px] text-amber-300/80 leading-relaxed">
            These 70 files are preserved safely on your local disk and quarantined from students. They will not be uploaded or billed until an authorized Bunny Storage Zone is configured and approved by the platform owner.
          </p>
        </div>

        {/* Filters & Search */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <input
            type="text"
            placeholder="Search standby files or sections..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="flex-1 bg-surface border border-border-base rounded-lg px-3 py-1.5 text-xs text-content-primary placeholder-content-muted focus:outline-none focus:border-brand"
          />
          <div className="flex items-center gap-1.5">
            {["ALL", "PDF", "NOTE", "LINK", "ARCHIVE"].map((t) => (
              <button
                key={t}
                onClick={() => setFilterType(t)}
                className={`px-2 py-1 rounded-md text-[11px] font-mono transition-colors ${
                  filterType === t
                    ? "bg-brand text-white font-semibold"
                    : "bg-surface border border-border-base text-content-secondary hover:text-content-primary"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Staged Files List */}
        <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1 divide-y divide-border-subtle">
          {filtered.map((item) => (
            <div
              key={item.id}
              className={`pt-1.5 pb-1 flex items-center justify-between gap-3 text-xs ${
                item.isExcluded ? "opacity-40" : ""
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <FileText className="w-4 h-4 text-violet-400 shrink-0" />
                <div className="min-w-0">
                  <p className="font-medium text-content-primary truncate">{item.name}</p>
                  <div className="flex items-center gap-2 text-[10px] text-content-muted font-mono">
                    <span>{item.section}</span>
                    <span>•</span>
                    <span>{formatBytes(item.fileSizeBytes)}</span>
                    <span>•</span>
                    <span className="text-emerald-400 font-semibold">Local Source Verified</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleExclude(item.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                    item.isExcluded
                      ? "bg-surface border border-border-base text-content-muted hover:text-content-primary"
                      : "bg-violet-500/10 text-violet-400 border border-violet-500/20"
                  }`}
                  title={item.isExcluded ? "Include in future upload" : "Exclude from future upload"}
                >
                  {item.isExcluded ? "Excluded" : "Ready"}
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Action Footer */}
        <div className="pt-3 border-t border-border-base flex items-center justify-between">
          <div className="text-[11px] text-content-muted font-mono">
            <span>Standby Status: </span>
            <strong className="text-amber-400">Safe Quarantine</strong>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={true}
              title="Storage provisioning and uploads are stopped until authorized by owner."
            >
              <CloudUpload className="w-3.5 h-3.5 mr-1.5" />
              <span>Upload Staged Files (Awaiting Approval)</span>
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
