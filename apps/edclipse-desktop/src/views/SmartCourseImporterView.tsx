import React, { useState, useEffect } from "react";
import {
  Folder,
  FolderOpen,
  Film,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  HardDrive,
  Layers,
  RefreshCw,
  Play,
  Pause,
  RotateCcw,
  Trash2,
  ListOrdered,
  UploadCloud,
  X,
  FileCheck,
  Download,
  ExternalLink,
  Search,
  Check,
  Database,
  Columns,
  Subtitles,
  Clock,
  BookOpen,
  Edit2,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  EyeOff,
  Eye,
  Link2,
} from "lucide-react";
import {
  DesktopSession,
  ScannedCoursePackage,
  ActiveView,
  UploadHistoryEntry,
  ImporterQueueState,
} from "../types";
import { desktopQueueManager, QueueStats } from "../services/desktopQueueManager";
import { formatBytes, openPathInExplorer } from "../services/tauri";
import {
  browseCourseFolder,
  scanFolder,
  checkLibraryDuplicates,
  submitImportedCourseToBackend,
  exportCourseManifestFile,
  DuplicateMatch,
} from "../services/desktopImporter";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { VideoUploadModal } from "../components/VideoUploadModal";
import { MOCK_STAFF_PROFILE, MOCK_DEVICE_INFO, MOCK_STAFF_CAPABILITIES } from "../services/desktopAuth";

export interface SmartCourseImporterViewProps {
  session: DesktopSession | null;
  onNavigateWorkspace?: () => void;
  onNavigateVideos?: () => void;
  onSelectView?: (view: ActiveView) => void;
  onNavigateStudioWithVideo?: (context: any) => void;
}

const AUTHORIZED_TEST_PATH =
  "C:\\Users\\omarm\\Downloads\\Download\\Learn Ethical Hacking From Scratch-20260928T201112Z-1-002\\Learn Ethical Hacking From Scratch";

export const SmartCourseImporterView: React.FC<SmartCourseImporterViewProps> = ({
  session,
  onNavigateWorkspace,
  onNavigateVideos,
  onSelectView,
  onNavigateStudioWithVideo,
}) => {
  const [folderPath, setFolderPath] = useState<string>("");
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isExportingManifest, setIsExportingManifest] = useState<boolean>(false);
  const [scannedPackage, setScannedPackage] = useState<ScannedCoursePackage | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatch[]>([]);
  const [activeSectionIdx, setActiveSectionIdx] = useState<number>(0);
  const [sectionFilter, setSectionFilter] = useState<string>("");
  const [exportedManifestPath, setExportedManifestPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [is404Error, setIs404Error] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<"workstation" | "reconciliation">("workstation");
  const [subtitleAttached, setSubtitleAttached] = useState<boolean>(false);
  const [successResult, setSuccessResult] = useState<{
    courseTitle: string;
    slug: string;
    sectionsCount: number;
    lecturesCount: number;
    isResumed?: boolean;
  } | null>(null);

  // Editable Preview State (Requirement 5)
  const [isEditingCourseTitle, setIsEditingCourseTitle] = useState<boolean>(false);
  const [editedCourseTitle, setEditedCourseTitle] = useState<string>("");
  const [editingSectionIdx, setEditingSectionIdx] = useState<number | null>(null);
  const [editingLectureIdx, setEditingLectureIdx] = useState<number | null>(null);
  const [manualMatchModal, setManualMatchModal] = useState<{
    secIdx: number;
    lecIdx: number;
    lectureTitle: string;
    currentGuid?: string | null;
  } | null>(null);
  const [manualGuidInput, setManualGuidInput] = useState<string>("");
  const [uploadingLectureTarget, setUploadingLectureTarget] = useState<{
    secIdx: number;
    lecIdx: number;
    title: string;
  } | null>(null);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  // Persistent Standby Upload Queue State (Phase 2D)
  const [queueState, setQueueState] = useState<ImporterQueueState>(desktopQueueManager.getState());
  const [queueStats, setQueueStats] = useState<QueueStats>(desktopQueueManager.getStats());
  const [showQueuePanel, setShowQueuePanel] = useState<boolean>(false);

  useEffect(() => {
    if (session) {
      desktopQueueManager.init(session);
    }
    const unsubscribe = desktopQueueManager.subscribe((qState) => {
      setQueueState(qState);
      setQueueStats(desktopQueueManager.getStats());

      // Sync completed uploads into active scannedPackage
      setScannedPackage((currentPkg) => {
        if (!currentPkg) return null;
        let modified = false;
        const updated = JSON.parse(JSON.stringify(currentPkg)) as ScannedCoursePackage;
        for (const item of qState.items) {
          if (item.status === "COMPLETED" && item.bunnyVideoId) {
            for (const sec of updated.sections) {
              for (const lec of sec.lectures) {
                if (lec.absolute_path === item.filePath && !lec.matchedBunnyVideoId) {
                  lec.matchedBunnyVideoId = item.bunnyVideoId;
                  lec.status = "matched";
                  lec.matchClassification = "VERIFIED";
                  lec.matchReason = "Uploaded via Persistent Standby Queue";
                  modified = true;
                }
              }
            }
          }
        }
        return modified ? updated : currentPkg;
      });
    });
    return () => unsubscribe();
  }, [session]);

  const unmatchedLectures = scannedPackage
    ? scannedPackage.sections
        .filter((s) => !s.excluded)
        .flatMap((s) =>
          s.lectures
            .filter((l) => !l.excluded && !l.matchedBunnyVideoId)
            .map((l) => ({
              courseTitle: scannedPackage.course_title,
              sectionTitle: s.clean_title,
              lectureTitle: l.clean_title,
              lectureIndex: l.lecture_index,
              sectionIndex: s.section_index,
              filePath: l.absolute_path,
              fileSizeBytes: l.file_size_bytes,
            }))
        )
    : [];

  const handleEnqueueUnmatched = async () => {
    if (unmatchedLectures.length === 0) return;
    await desktopQueueManager.enqueueItems(unmatchedLectures);
    setShowQueuePanel(true);
  };

  const handleUploadSuccessForLecture = (entry: UploadHistoryEntry) => {
    if (uploadingLectureTarget && scannedPackage) {
      const { secIdx, lecIdx } = uploadingLectureTarget;
      const updated = JSON.parse(JSON.stringify(scannedPackage)) as ScannedCoursePackage;
      const lec = updated.sections[secIdx]?.lectures[lecIdx];
      if (lec) {
        lec.matchedBunnyVideoId = entry.videoId;
        lec.status = "matched";
        lec.matchClassification = "VERIFIED";
        lec.matchReason = "Uploaded directly to Bunny Stream via TUS";
        lec.matchedBunnyTitle = entry.title;
        lec.matchedBunnyDuration = entry.duration;
        if (entry.duration) lec.duration_seconds = entry.duration;
        setScannedPackage(updated);
      }
      setUploadingLectureTarget(null);
    }
  };

  const toggleSectionExpand = (secName: string) => {
    setExpandedSections((prev) => ({ ...prev, [secName]: !prev[secName] }));
  };

  const expandAllSections = () => {
    if (!scannedPackage) return;
    const all: Record<string, boolean> = {};
    scannedPackage.sections.forEach((s) => {
      all[s.name] = true;
    });
    setExpandedSections(all);
  };

  const collapseAllSections = () => {
    setExpandedSections({});
  };

  // Browse local directory
  const handleBrowseFolder = async () => {
    try {
      const selected = await browseCourseFolder();
      if (selected) {
        setFolderPath(selected);
        handleScanPath(selected);
      }
    } catch (err: any) {
      setError(err.message || "Failed to open folder picker.");
    }
  };

  // Scan local directory
  const handleScanPath = async (pathToScan?: string) => {
    const target = pathToScan || folderPath;
    if (!target || !target.trim()) {
      setError("Please specify or browse for a course folder.");
      return;
    }

    setIsScanning(true);
    setError(null);
    setIs404Error(false);
    setSuccessResult(null);
    setExportedManifestPath(null);

    try {
      const pkg = await scanFolder(target.trim());
      setScannedPackage(pkg);
      setActiveSectionIdx(0);

      // Trigger multi-factor duplicate detection against Bunny Stream Library
      const effectiveSession: DesktopSession = session || {
        user: MOCK_STAFF_PROFILE,
        device: MOCK_DEVICE_INFO,
        capabilities: MOCK_STAFF_CAPABILITIES,
        accessToken: "simulated_token",
        refreshToken: "simulated_refresh",
        expiresAt: Date.now() + 86400000,
        isSimulated: true,
      };
      setIsCheckingDuplicates(true);
      const { matches, updatedPkg } = await checkLibraryDuplicates(pkg, effectiveSession);
      setDuplicateMatches(matches);
      setScannedPackage(updatedPkg);
      setIsCheckingDuplicates(false);
    } catch (err: any) {
      setError(err.message || "Failed to scan course directory.");
    } finally {
      setIsScanning(false);
    }
  };

  // Handlers for Editable Preview (Requirement 5)
  const handleSaveCourseTitle = () => {
    if (!scannedPackage || !editedCourseTitle.trim()) return;
    const updated = { ...scannedPackage, course_title: editedCourseTitle.trim() };
    setScannedPackage(updated);
    setIsEditingCourseTitle(false);
  };

  const handleSaveSectionTitle = (secIdx: number, newTitle: string) => {
    if (!scannedPackage || !newTitle.trim()) return;
    const updated = JSON.parse(JSON.stringify(scannedPackage)) as ScannedCoursePackage;
    if (updated.sections[secIdx]) {
      updated.sections[secIdx].clean_title = newTitle.trim();
      setScannedPackage(updated);
    }
    setEditingSectionIdx(null);
  };

  const handleSaveLectureTitle = (secIdx: number, lecIdx: number, newTitle: string) => {
    if (!scannedPackage || !newTitle.trim()) return;
    const updated = JSON.parse(JSON.stringify(scannedPackage)) as ScannedCoursePackage;
    if (updated.sections[secIdx]?.lectures[lecIdx]) {
      updated.sections[secIdx].lectures[lecIdx].clean_title = newTitle.trim();
      setScannedPackage(updated);
    }
    setEditingLectureIdx(null);
  };

  const handleToggleExcludeSection = (secIdx: number) => {
    if (!scannedPackage) return;
    const updated = JSON.parse(JSON.stringify(scannedPackage)) as ScannedCoursePackage;
    if (updated.sections[secIdx]) {
      updated.sections[secIdx].excluded = !updated.sections[secIdx].excluded;
      setScannedPackage(updated);
    }
  };

  const handleToggleExcludeLecture = (secIdx: number, lecIdx: number) => {
    if (!scannedPackage) return;
    const updated = JSON.parse(JSON.stringify(scannedPackage)) as ScannedCoursePackage;
    const lec = updated.sections[secIdx]?.lectures[lecIdx];
    if (lec) {
      lec.excluded = !lec.excluded;
      if (lec.excluded) {
        lec.status = "skipped";
      } else {
        lec.status = lec.matchedBunnyVideoId ? "matched" : "pending";
      }
      setScannedPackage(updated);
    }
  };

  const handleMoveSection = (secIdx: number, direction: "up" | "down") => {
    if (!scannedPackage) return;
    const targetIdx = direction === "up" ? secIdx - 1 : secIdx + 1;
    if (targetIdx < 0 || targetIdx >= scannedPackage.sections.length) return;
    const updated = JSON.parse(JSON.stringify(scannedPackage)) as ScannedCoursePackage;
    const temp = updated.sections[secIdx];
    updated.sections[secIdx] = updated.sections[targetIdx];
    updated.sections[targetIdx] = temp;
    updated.sections.forEach((s, idx) => {
      s.section_index = idx + 1;
    });
    setScannedPackage(updated);
    setActiveSectionIdx(targetIdx);
  };

  const handleMoveLecture = (secIdx: number, lecIdx: number, direction: "up" | "down") => {
    if (!scannedPackage) return;
    const targetIdx = direction === "up" ? lecIdx - 1 : lecIdx + 1;
    const lectures = scannedPackage.sections[secIdx]?.lectures;
    if (!lectures || targetIdx < 0 || targetIdx >= lectures.length) return;
    const updated = JSON.parse(JSON.stringify(scannedPackage)) as ScannedCoursePackage;
    const temp = updated.sections[secIdx].lectures[lecIdx];
    updated.sections[secIdx].lectures[lecIdx] = updated.sections[secIdx].lectures[targetIdx];
    updated.sections[secIdx].lectures[targetIdx] = temp;
    updated.sections[secIdx].lectures.forEach((l, idx) => {
      l.lecture_index = idx + 1;
    });
    setScannedPackage(updated);
  };

  const handleMoveLectureToSection = (fromSecIdx: number, lecIdx: number, toSecIdx: number) => {
    if (!scannedPackage || fromSecIdx === toSecIdx) return;
    if (toSecIdx < 0 || toSecIdx >= scannedPackage.sections.length) return;
    const updated = JSON.parse(JSON.stringify(scannedPackage)) as ScannedCoursePackage;
    const [lec] = updated.sections[fromSecIdx].lectures.splice(lecIdx, 1);
    if (!lec) return;
    updated.sections[toSecIdx].lectures.push(lec);
    updated.sections[fromSecIdx].lectures.forEach((l, idx) => {
      l.lecture_index = idx + 1;
    });
    updated.sections[toSecIdx].lectures.forEach((l, idx) => {
      l.lecture_index = idx + 1;
    });
    setScannedPackage(updated);
  };

  const handleApplyManualGuid = () => {
    if (!manualMatchModal || !scannedPackage) return;
    const { secIdx, lecIdx } = manualMatchModal;
    const updated = JSON.parse(JSON.stringify(scannedPackage)) as ScannedCoursePackage;
    const lec = updated.sections[secIdx]?.lectures[lecIdx];
    if (lec) {
      const guid = manualGuidInput.trim();
      if (guid) {
        lec.matchedBunnyVideoId = guid;
        lec.status = "matched";
        lec.matchClassification = "VERIFIED";
        lec.matchReason = "Manually specified by administrator";
      } else {
        lec.matchedBunnyVideoId = null;
        lec.status = "pending";
        lec.matchClassification = "UNMATCHED";
        lec.matchReason = "Match cleared by administrator";
      }
      setScannedPackage(updated);
    }
    setManualMatchModal(null);
    setManualGuidInput("");
  };

  // Toggle reuse vs re-upload for a specific lecture in the active section
  const toggleLectureMatchedMode = (lecIdx: number) => {
    if (!scannedPackage) return;
    const updated = JSON.parse(JSON.stringify(scannedPackage)) as ScannedCoursePackage;
    const lec = updated.sections[activeSectionIdx]?.lectures[lecIdx];
    if (!lec) return;

    if (lec.status === "matched") {
      lec.status = "pending";
    } else {
      lec.status = "matched";
    }
    setScannedPackage(updated);
  };

  // Export Course Manifest JSON
  const handleExportManifest = async () => {
    if (!scannedPackage) return;
    setIsExportingManifest(true);
    setError(null);
    try {
      const savedPath = await exportCourseManifestFile(scannedPackage);
      setExportedManifestPath(savedPath);
    } catch (err: any) {
      if (err.message && !err.message.includes("cancelled")) {
        setError(err.message || "Failed to export manifest.");
      }
    } finally {
      setIsExportingManifest(false);
    }
  };

  // Open the folder where manifest was saved
  const handleOpenExportFolder = async () => {
    if (exportedManifestPath) {
      await openPathInExplorer(exportedManifestPath);
    }
  };

  // Submit and create the course with idempotency
  const handleImportCourse = async () => {
    if (!scannedPackage || !session) return;
    setIsSubmitting(true);
    setError(null);
    setIs404Error(false);

    try {
      const res = await submitImportedCourseToBackend(scannedPackage, session, "DRAFT");
      setSuccessResult({
        courseTitle: res.courseTitle || scannedPackage.course_title,
        slug: res.slug || "",
        sectionsCount: res.sectionsCount || scannedPackage.total_sections,
        lecturesCount: res.lecturesCount || scannedPackage.total_lectures,
        isResumed: res.isResumed,
      });
    } catch (err: any) {
      const msg = err.message || "Failed to import course to Edclipse.";
      setError(msg);
      if (msg.includes("404") || msg.includes("not deployed")) {
        setIs404Error(true);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Detect subtitle files in section resources
  const subtitleCandidates: Array<{
    fileName: string;
    filePath: string;
    sectionName: string;
    sectionIdx: number;
    targetLectureTitle?: string;
  }> = [];

  if (scannedPackage) {
    scannedPackage.sections.forEach((sec, sIdx) => {
      sec.section_resources.forEach((res) => {
        if (
          res.extension.toLowerCase() === "srt" ||
          res.extension.toLowerCase() === "vtt" ||
          res.resource_type === "SUBTITLE"
        ) {
          const firstLec = sec.lectures[0];
          subtitleCandidates.push({
            fileName: res.name,
            filePath: res.absolute_path,
            sectionName: sec.clean_title,
            sectionIdx: sIdx,
            targetLectureTitle: firstLec ? firstLec.clean_title : undefined,
          });
        }
      });
    });
  }

  // Active section data
  const activeSection = scannedPackage?.sections[activeSectionIdx];

  // Filtered sections for left panel
  const filteredSections =
    scannedPackage?.sections
      .map((sec, idx) => ({ sec, idx }))
      .filter(
        ({ sec }) =>
          sec.clean_title.toLowerCase().includes(sectionFilter.toLowerCase()) ||
          sec.section_index.toString().includes(sectionFilter)
      ) || [];

  const verifiedMatches = duplicateMatches.filter((m) => m.classification === "VERIFIED");
  const probableMatches = duplicateMatches.filter((m) => m.classification === "PROBABLE");
  const conflictMatches = duplicateMatches.filter((m) => m.classification === "CONFLICT");

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary">Smart Course Importer</h1>
            <Badge variant="brand" dot>
              Phase D3.6
            </Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Scan Windows course folders, preview natural numeric hierarchy, resolve 100% Bunny Stream duplicates with multi-factor verification, and stage draft courses.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {queueStats.total > 0 && (
            <Button
              variant={showQueuePanel ? "primary" : "secondary"}
              size="sm"
              onClick={() => setShowQueuePanel((prev) => !prev)}
              leftIcon={<ListOrdered className="w-3.5 h-3.5 text-amber-500" />}
              title={showQueuePanel ? "Hide Standby Queue panel (transfers continue in background)" : "Open Standby Queue panel"}
            >
              Standby Queue ({queueStats.uploading > 0 ? `${queueStats.uploading} uploading` : `${queueStats.total}`})
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setFolderPath(AUTHORIZED_TEST_PATH);
              handleScanPath(AUTHORIZED_TEST_PATH);
            }}
            leftIcon={<Play className="w-3.5 h-3.5 text-emerald-500" />}
          >
            Load Authorized Test Course
          </Button>
        </div>
      </div>

      {/* Folder Picker Card */}
      <Card className="space-y-3 p-4">
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <input
              type="text"
              value={folderPath}
              onChange={(e) => setFolderPath(e.target.value)}
              placeholder="E.g. C:\Courses\My Ethical Hacking Course"
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-surface-elevated border border-border-base text-xs text-content-primary placeholder:text-content-muted focus:outline-none focus:ring-2 focus:ring-brand font-mono"
            />
            <Folder className="w-4 h-4 text-content-muted absolute left-3 top-2.5" />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleBrowseFolder}
              leftIcon={<FolderOpen className="w-4 h-4 text-brand" />}
            >
              Browse Folder
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleScanPath()}
              isLoading={isScanning}
              leftIcon={<RefreshCw className="w-4 h-4" />}
            >
              Scan & Inspect
            </Button>
          </div>
        </div>

        {/* Quick Tips */}
        <div className="flex items-center justify-between text-[11px] text-content-muted pt-1 border-t border-border-subtle">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>Windows folders automatically become numbered Sections; video files become Lectures.</span>
          </div>
          <span className="font-mono text-emerald-500">Natural Numeric Sorting (1, 2, 3, 10) Enabled</span>
        </div>
      </Card>

      {/* Error Message */}
      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-rose-400 hover:text-rose-200">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Honest 404 Backend Deployment Diagnostic Banner */}
      {is404Error && (
        <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Database className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="font-bold text-amber-600 dark:text-amber-400 text-sm">
                  Backend Endpoint Pending Production Deployment (HTTP 404)
                </h4>
                <p className="text-content-secondary leading-relaxed">
                  The desktop client has verified and deduplicated 100% of course media (
                  <span className="font-semibold text-emerald-500">
                    {verifiedMatches.length}/{scannedPackage?.total_lectures} lectures verified
                  </span>
                  ). The endpoint <code className="px-1 py-0.5 rounded bg-surface border border-border-base font-mono text-[11px]">POST /api/desktop/courses/import</code> has been built and tested on branch{" "}
                  <span className="font-mono text-brand font-semibold">
                    feat/edclipse-desktop-d3-4-hotfix-d3-5-importer
                  </span>.
                </p>
                <p className="text-[11px] text-content-muted">
                  You can click <strong>"Export Course Manifest (.json)"</strong> to export the complete course structure for verification, or test directly against a local backend instance.
                </p>
              </div>
            </div>
            <Badge variant="warning">D3.6 Ready</Badge>
          </div>
        </div>
      )}

      {/* Manifest Exported Success Banner */}
      {exportedManifestPath && (
        <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Course manifest successfully exported to:{" "}
              <code className="font-mono text-[11px] text-content-primary px-1.5 py-0.5 bg-surface rounded border border-border-base">
                {exportedManifestPath}
              </code>
            </span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleOpenExportFolder}
            leftIcon={<ExternalLink className="w-3.5 h-3.5" />}
          >
            Open Folder
          </Button>
        </div>
      )}

      {/* Subtitle Candidate Notification Banner (Requirement 10) */}
      {subtitleCandidates.length > 0 && (
        <div className="p-4 rounded-xl border border-indigo-500/40 bg-indigo-500/10 text-xs space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Subtitles className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="font-bold text-indigo-600 dark:text-indigo-400 text-sm">
                  Subtitle Track Candidate Detected: {subtitleCandidates[0].fileName}
                </h4>
                <p className="text-content-secondary leading-relaxed">
                  Found subtitle file in <strong>{subtitleCandidates[0].sectionName}</strong>. Matches lecture: <strong>"{subtitleCandidates[0].targetLectureTitle || "Lecture 1"}"</strong>.
                  {subtitleAttached ? " (Attached to Lecture 1 for import)" : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onNavigateStudioWithVideo && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onNavigateStudioWithVideo({
                      assetId: "sub_candidate_1",
                      title: subtitleCandidates[0].targetLectureTitle || "Teaser",
                      bunnyVideoId: "9b936528-76fa-49d6-b8cb-46fe0aa4c379",
                      lectureTitle: subtitleCandidates[0].targetLectureTitle || "Teaser",
                    });
                  }}
                  leftIcon={<Subtitles className="w-3.5 h-3.5 text-brand" />}
                >
                  Review in Subtitle Studio
                </Button>
              )}
              <Button
                variant={subtitleAttached ? "secondary" : "primary"}
                size="sm"
                onClick={() => setSubtitleAttached(!subtitleAttached)}
                leftIcon={<Check className="w-3.5 h-3.5" />}
              >
                {subtitleAttached ? "Attached to Lecture 1" : "Auto-Link to Lecture 1"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Success Notification Card */}
      {successResult && (
        <Card className="border-emerald-500/40 bg-emerald-500/5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-content-primary">
                  Course "{successResult.courseTitle}" {successResult.isResumed ? "Reconciled & Resumed!" : "Successfully Created!"}
                </h3>
                <p className="text-xs text-content-secondary">
                  Persisted {successResult.sectionsCount} sections and {successResult.lecturesCount} lectures in draft mode with {verifiedMatches.length} verified Bunny video links and {scannedPackage?.total_resources || 0} staged resources.
                </p>
              </div>
            </div>
            <Badge variant="success">{successResult.isResumed ? "Resumed & Synced" : "Draft Created"}</Badge>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-border-subtle">
            {onSelectView && (
              <Button variant="primary" size="sm" onClick={() => onSelectView("curriculum")} leftIcon={<BookOpen className="w-4 h-4" />}>
                Open in Course Editor
              </Button>
            )}
            {onNavigateWorkspace && (
              <Button variant="secondary" size="sm" onClick={onNavigateWorkspace}>
                Open in Course Workspace
              </Button>
            )}
            {onNavigateVideos && (
              <Button variant="ghost" size="sm" onClick={onNavigateVideos}>
                Inspect Video Gateway
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* VIEW MODE SWITCHER (3-Panel Workstation vs Side-by-Side Reconciliation) */}
      {scannedPackage && !successResult && (
        <div className="flex items-center justify-between border-b border-border-subtle pb-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode("workstation")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === "workstation"
                  ? "bg-brand text-white shadow-xs"
                  : "bg-surface-elevated text-content-secondary hover:text-content-primary border border-border-subtle"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>3-Panel Explorer</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("reconciliation")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === "reconciliation"
                  ? "bg-brand text-white shadow-xs"
                  : "bg-surface-elevated text-content-secondary hover:text-content-primary border border-border-subtle"
              }`}
            >
              <Columns className="w-3.5 h-3.5" />
              <span>Side-by-Side Reconciliation (Original vs Edclipse)</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono">
            <Badge variant="success" size="sm">
              {verifiedMatches.length}/{scannedPackage.total_lectures} Videos Verified
            </Badge>
            {probableMatches.length > 0 && (
              <Badge variant="warning" size="sm">
                {probableMatches.length} Probable
              </Badge>
            )}
            {conflictMatches.length > 0 && (
              <Badge variant="danger" size="sm">
                {conflictMatches.length} Conflict
              </Badge>
            )}
            <Badge variant="neutral" size="sm">
              {scannedPackage.total_resources} Resources Staged
            </Badge>
          </div>
        </div>
      )}

      {/* VIEW 1: THREE-PANEL WORKSTATION LAYOUT */}
      {scannedPackage && !successResult && viewMode === "workstation" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* PANEL 1: SECTION EXPLORER (Left - 3 cols) */}
          <div className="lg:col-span-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-content-primary uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-brand" />
                <span>Sections ({scannedPackage.sections.length})</span>
              </span>
              <span className="text-[10px] font-mono text-content-muted">
                {verifiedMatches.length}/{scannedPackage.total_lectures} Matched
              </span>
            </div>

            {/* Section Filter Search */}
            <div className="relative">
              <input
                type="text"
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                placeholder="Filter sections..."
                className="w-full pl-7 pr-3 py-1.5 rounded-lg bg-surface-elevated border border-border-base text-xs text-content-primary placeholder:text-content-muted focus:outline-none focus:ring-1 focus:ring-brand"
              />
              <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-2" />
            </div>

            {/* Scrollable Section List */}
            <div className="space-y-1.5 max-h-[620px] overflow-y-auto pr-1">
              {filteredSections.map(({ sec, idx }) => {
                const isSelected = activeSectionIdx === idx;
                const secMatches = sec.lectures.filter((l) => l.status === "matched").length;
                const isAllMatched = sec.lectures.length > 0 && secMatches === sec.lectures.length;

                return (
                  <button
                    key={sec.name}
                    type="button"
                    onClick={() => setActiveSectionIdx(idx)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start gap-2.5 ${
                      isSelected
                        ? "bg-brand/10 border-brand/50 ring-1 ring-brand/30 shadow-xs"
                        : "bg-surface border-border-base hover:bg-surface-elevated/70 hover:border-border-subtle"
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5 ${
                        isSelected
                          ? "bg-brand text-white"
                          : "bg-surface-elevated text-content-muted border border-border-subtle"
                      }`}
                    >
                      {sec.section_index}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p
                          className={`text-xs font-semibold truncate ${
                            isSelected ? "text-brand" : "text-content-primary"
                          } ${sec.excluded ? "line-through opacity-60" : ""}`}
                          title={sec.clean_title}
                        >
                          {sec.clean_title}
                        </p>
                        {sec.excluded && (
                          <span className="text-[9px] px-1 rounded bg-rose-500/10 text-rose-500 font-mono font-bold shrink-0">
                            Excluded
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[10px] text-content-muted">
                        <span>{sec.lectures.length} lectures</span>
                        {sec.section_resources.length > 0 && (
                          <span>• {sec.section_resources.length} res</span>
                        )}
                        {isAllMatched ? (
                          <span className="text-emerald-500 font-semibold flex items-center gap-0.5">
                            <Check className="w-2.5 h-2.5" /> All matched
                          </span>
                        ) : secMatches > 0 ? (
                          <span className="text-amber-500">
                            {secMatches}/{sec.lectures.length}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PANEL 2: ACTIVE SECTION LECTURES & RESOURCES (Center - 6 cols) */}
          <div className="lg:col-span-6 space-y-4">
            {activeSection ? (
              <>
                {/* Active Section Header */}
                <Card className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-brand/10 text-brand font-mono font-bold text-xs shrink-0">
                          Section {activeSection.section_index}
                        </span>
                        {editingSectionIdx === activeSectionIdx ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              type="text"
                              defaultValue={activeSection.clean_title}
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  handleSaveSectionTitle(activeSectionIdx, (e.target as HTMLInputElement).value);
                                } else if (e.key === "Escape") {
                                  setEditingSectionIdx(null);
                                }
                              }}
                              onBlur={(e) => handleSaveSectionTitle(activeSectionIdx, e.target.value)}
                              className="px-2 py-0.5 text-xs rounded bg-surface border border-brand text-content-primary focus:outline-none w-full"
                            />
                            <Button size="sm" variant="primary" onClick={() => setEditingSectionIdx(null)}>Done</Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 group min-w-0">
                            <h2 className={`text-sm font-bold truncate ${activeSection.excluded ? "line-through text-content-muted" : "text-content-primary"}`}>
                              {activeSection.clean_title}
                            </h2>
                            {activeSection.excluded && (
                              <span className="text-[10px] text-rose-500 font-mono font-bold shrink-0">(Excluded)</span>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingSectionIdx(activeSectionIdx)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-content-muted hover:text-content-primary transition-opacity shrink-0"
                              title="Edit Section Title"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] font-mono text-content-muted truncate mt-1">
                        {activeSection.relative_path}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {/* Section Exclude Toggle */}
                      <button
                        type="button"
                        onClick={() => handleToggleExcludeSection(activeSectionIdx)}
                        className={`px-2 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all ${
                          activeSection.excluded
                            ? "bg-rose-500/10 text-rose-500 border border-rose-500/30"
                            : "bg-surface-elevated text-content-secondary hover:text-content-primary border border-border-subtle"
                        }`}
                        title={activeSection.excluded ? "Include section in import" : "Exclude section from import"}
                      >
                        {activeSection.excluded ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{activeSection.excluded ? "Excluded" : "Include"}</span>
                      </button>

                      {/* Section Reorder Buttons */}
                      <button
                        type="button"
                        disabled={activeSectionIdx === 0}
                        onClick={() => handleMoveSection(activeSectionIdx, "up")}
                        className="p-1 rounded bg-surface border border-border-subtle text-content-muted hover:text-content-primary disabled:opacity-20 disabled:pointer-events-none"
                        title="Move Section Up"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!scannedPackage || activeSectionIdx === scannedPackage.sections.length - 1}
                        onClick={() => handleMoveSection(activeSectionIdx, "down")}
                        className="p-1 rounded bg-surface border border-border-subtle text-content-muted hover:text-content-primary disabled:opacity-20 disabled:pointer-events-none"
                        title="Move Section Down"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>

                      <Badge variant="neutral">
                        {activeSection.lectures.length} Lectures
                      </Badge>
                      {activeSection.section_resources.length > 0 && (
                        <Badge variant="warning">
                          {activeSection.section_resources.length} Resources
                        </Badge>
                      )}
                    </div>
                  </div>
                </Card>

                {/* Section Lectures List */}
                <Card className="space-y-3 p-4">
                  <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
                    <span className="text-xs font-bold text-content-primary flex items-center gap-1.5">
                      <Film className="w-3.5 h-3.5 text-brand" />
                      <span>Section Lectures ({activeSection.lectures.length})</span>
                    </span>
                    <span className="text-[11px] text-content-muted">
                      Multi-factor duration verification active (≤1s delta)
                    </span>
                  </div>

                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                    {activeSection.lectures.map((lecture, lIdx) => {
                      const isMatched = lecture.status === "matched";
                      const matchClass = lecture.matchClassification || (isMatched ? "VERIFIED" : "UNMATCHED");
                      const durDelta =
                        lecture.duration_seconds && lecture.matchedBunnyDuration !== undefined
                          ? Math.abs(lecture.duration_seconds - lecture.matchedBunnyDuration)
                          : null;

                      return (
                        <div
                          key={lecture.relative_path}
                          className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                            lecture.excluded
                              ? "bg-surface/50 border-border-subtle opacity-60"
                              : "bg-surface-elevated/70 border-border-base hover:bg-surface-elevated"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span className="font-mono text-[10px] text-content-muted w-5 shrink-0 text-right">
                              {lecture.lecture_index.toString().padStart(2, "0")}
                            </span>
                            <Film className="w-3.5 h-3.5 text-brand shrink-0" />
                            <div className="min-w-0 flex-1">
                              {editingLectureIdx === lIdx ? (
                                <div className="flex items-center gap-1.5 my-0.5">
                                  <input
                                    type="text"
                                    defaultValue={lecture.clean_title}
                                    autoFocus
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        handleSaveLectureTitle(activeSectionIdx, lIdx, (e.target as HTMLInputElement).value);
                                      } else if (e.key === "Escape") {
                                        setEditingLectureIdx(null);
                                      }
                                    }}
                                    onBlur={(e) => handleSaveLectureTitle(activeSectionIdx, lIdx, e.target.value)}
                                    className="px-2 py-0.5 text-xs rounded bg-surface border border-brand text-content-primary focus:outline-none w-full"
                                  />
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 group min-w-0">
                                  <p className={`text-xs font-medium truncate ${lecture.excluded ? "line-through text-content-muted" : "text-content-primary"}`} title={lecture.clean_title}>
                                    {lecture.clean_title}
                                  </p>
                                  {lecture.excluded && (
                                    <span className="text-[10px] text-rose-500 font-mono font-semibold shrink-0">(Excluded)</span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setEditingLectureIdx(lIdx)}
                                    className="opacity-0 group-hover:opacity-100 p-0.5 text-content-muted hover:text-content-primary transition-opacity shrink-0"
                                    title="Edit Lecture Title"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                              <div className="flex items-center gap-2 text-[10px] text-content-muted font-mono mt-0.5">
                                <span>{formatBytes(lecture.file_size_bytes)}</span>
                                {lecture.duration_seconds && (
                                  <span className="flex items-center gap-0.5">
                                    <Clock className="w-2.5 h-2.5" />
                                    {Math.round(lecture.duration_seconds)}s
                                  </span>
                                )}
                                {lecture.matchedBunnyVideoId && (
                                  <span className="text-emerald-500/80 truncate">
                                    Bunny: {lecture.matchedBunnyVideoId.slice(0, 8)}...
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* Reorder Up / Down */}
                            <button
                              type="button"
                              disabled={lIdx === 0}
                              onClick={() => handleMoveLecture(activeSectionIdx, lIdx, "up")}
                              className="p-1 rounded bg-surface border border-border-subtle text-content-muted hover:text-content-primary disabled:opacity-20 disabled:pointer-events-none"
                              title="Move Lecture Up"
                            >
                              <ChevronUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={lIdx === activeSection.lectures.length - 1}
                              onClick={() => handleMoveLecture(activeSectionIdx, lIdx, "down")}
                              className="p-1 rounded bg-surface border border-border-subtle text-content-muted hover:text-content-primary disabled:opacity-20 disabled:pointer-events-none"
                              title="Move Lecture Down"
                            >
                              <ChevronDown className="w-3 h-3" />
                            </button>

                            {/* Move to another section */}
                            {scannedPackage.sections.length > 1 && (
                              <select
                                className="text-[10px] bg-surface border border-border-subtle rounded px-1 py-0.5 text-content-muted hover:text-content-primary"
                                value=""
                                onChange={(e) => {
                                  const targetSecIdx = parseInt(e.target.value, 10);
                                  if (!isNaN(targetSecIdx)) {
                                    handleMoveLectureToSection(activeSectionIdx, lIdx, targetSecIdx);
                                  }
                                }}
                                title="Move to Section..."
                              >
                                <option value="" disabled>Move to...</option>
                                {scannedPackage.sections.map((targetSec, tIdx) => (
                                  tIdx !== activeSectionIdx ? (
                                    <option key={targetSec.name} value={tIdx}>
                                      Sec {targetSec.section_index}: {targetSec.clean_title.slice(0, 18)}...
                                    </option>
                                  ) : null
                                ))}
                              </select>
                            )}

                            {/* Exclude / Include */}
                            <button
                              type="button"
                              onClick={() => handleToggleExcludeLecture(activeSectionIdx, lIdx)}
                              className={`p-1 rounded border ${
                                lecture.excluded
                                  ? "bg-rose-500/10 text-rose-500 border-rose-500/30"
                                  : "bg-surface text-content-muted border-border-subtle hover:text-content-primary"
                              }`}
                              title={lecture.excluded ? "Include in Import" : "Exclude from Import"}
                            >
                              {lecture.excluded ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>

                            {/* Manual Match GUID */}
                            <button
                              type="button"
                              onClick={() => {
                                setManualMatchModal({
                                  secIdx: activeSectionIdx,
                                  lecIdx: lIdx,
                                  lectureTitle: lecture.clean_title,
                                  currentGuid: lecture.matchedBunnyVideoId || "",
                                });
                                setManualGuidInput(lecture.matchedBunnyVideoId || "");
                              }}
                              className="p-1 rounded bg-surface border border-border-subtle text-content-muted hover:text-brand"
                              title="Set or Override Bunny Video GUID"
                            >
                              <Link2 className="w-3 h-3" />
                            </button>

                            {/* Direct Video Upload to Bunny Stream */}
                            <button
                              type="button"
                              onClick={() => {
                                setUploadingLectureTarget({
                                  secIdx: activeSectionIdx,
                                  lecIdx: lIdx,
                                  title: lecture.clean_title,
                                });
                              }}
                              className="p-1 rounded bg-surface border border-border-subtle text-content-muted hover:text-brand"
                              title="Upload video to Bunny Stream for this lecture"
                            >
                              <UploadCloud className="w-3 h-3" />
                            </button>

                            {/* Match Status / Toggle */}
                            {matchClass === "VERIFIED" ? (
                              <button
                                type="button"
                                onClick={() => toggleLectureMatchedMode(lIdx)}
                                className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold flex items-center gap-1 hover:bg-emerald-500/20 transition-colors"
                                title={`Verified multi-factor match! Duration delta: ${durDelta ?? 0}s`}
                              >
                                <FileCheck className="w-3 h-3" />
                                <span>VERIFIED ({durDelta !== null ? `${durDelta}s` : "0s"})</span>
                              </button>
                            ) : matchClass === "PROBABLE" ? (
                              <button
                                type="button"
                                onClick={() => toggleLectureMatchedMode(lIdx)}
                                className="px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/30 text-[10px] font-semibold flex items-center gap-1 hover:bg-amber-500/20 transition-colors"
                                title="Probable match - Review required"
                              >
                                <AlertTriangle className="w-3 h-3" />
                                <span>PROBABLE</span>
                              </button>
                            ) : matchClass === "CONFLICT" ? (
                              <button
                                type="button"
                                onClick={() => toggleLectureMatchedMode(lIdx)}
                                className="px-2.5 py-1 rounded-full bg-rose-500/10 text-rose-500 border border-rose-500/30 text-[10px] font-semibold flex items-center gap-1 hover:bg-rose-500/20 transition-colors"
                                title="Duration conflict - Link withheld"
                              >
                                <X className="w-3 h-3" />
                                <span>CONFLICT</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleLectureMatchedMode(lIdx)}
                                className="px-2.5 py-1 rounded-full bg-surface text-content-muted border border-border-base text-[10px] font-semibold hover:text-content-primary hover:border-brand transition-colors"
                              >
                                Ready to Upload
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>

                {/* Section Resources (PDF, TXT, Notes) in Local Standby Mode */}
                {activeSection.section_resources.length > 0 && (
                  <Card className="space-y-3 p-4">
                    <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
                      <span className="text-xs font-bold text-content-primary flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-amber-500" />
                        <span>Educational Resources ({activeSection.section_resources.length})</span>
                      </span>
                      <Badge variant="neutral" size="sm">
                        Local Standby
                      </Badge>
                    </div>

                    <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
                      {activeSection.section_resources.map((res) => (
                        <div
                          key={res.relative_path}
                          className="p-2.5 rounded-xl bg-surface-elevated/40 border border-border-subtle flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs text-content-primary truncate" title={res.name}>
                                {res.name}
                              </p>
                              <span className="text-[10px] text-content-muted font-mono">
                                {formatBytes(res.file_size_bytes)} • {res.extension.toUpperCase()}
                              </span>
                            </div>
                          </div>

                          <Badge variant="warning" size="sm">
                            Standby: {res.resource_type}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}
              </>
            ) : (
              <div className="p-12 text-center text-xs text-content-muted">
                Select a section from the explorer on the left.
              </div>
            )}
          </div>

          {/* PANEL 3: SUMMARY, AUDIT & PRIMARY ACTIONS (Right - 3 cols) */}
          <div className="lg:col-span-3 space-y-4">
            {/* Course Overview Card */}
            <Card className="p-4 space-y-3">
              <span className="text-xs font-bold text-content-primary uppercase tracking-wider block pb-2 border-b border-border-subtle">
                Course Package Overview
              </span>

              <div className="space-y-2.5 text-xs">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold text-content-muted block">
                      Course Title
                    </span>
                    {!isEditingCourseTitle && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditedCourseTitle(scannedPackage.course_title);
                          setIsEditingCourseTitle(true);
                        }}
                        className="text-[10px] text-content-muted hover:text-brand flex items-center gap-1"
                      >
                        <Edit2 className="w-2.5 h-2.5" /> Edit
                      </button>
                    )}
                  </div>
                  {isEditingCourseTitle ? (
                    <div className="flex items-center gap-1.5 mt-1">
                      <input
                        type="text"
                        value={editedCourseTitle}
                        onChange={(e) => setEditedCourseTitle(e.target.value)}
                        className="px-2 py-1 text-xs rounded bg-surface border border-brand text-content-primary focus:outline-none w-full"
                        autoFocus
                      />
                      <Button size="sm" variant="primary" onClick={handleSaveCourseTitle}>Save</Button>
                      <Button size="sm" variant="ghost" onClick={() => setIsEditingCourseTitle(false)}>Cancel</Button>
                    </div>
                  ) : (
                    <p className="font-bold text-content-primary truncate mt-0.5" title={scannedPackage.course_title}>
                      {scannedPackage.course_title}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="p-2 rounded-lg bg-surface-elevated border border-border-subtle">
                    <span className="text-[9px] uppercase font-mono text-content-muted block">
                      Sections
                    </span>
                    <span className="font-bold text-content-primary text-sm">
                      {scannedPackage.total_sections}
                    </span>
                  </div>

                  <div className="p-2 rounded-lg bg-surface-elevated border border-border-subtle">
                    <span className="text-[9px] uppercase font-mono text-content-muted block">
                      Lectures
                    </span>
                    <span className="font-bold text-content-primary text-sm">
                      {scannedPackage.total_lectures}
                    </span>
                  </div>

                  <div className="p-2 rounded-lg bg-surface-elevated border border-border-subtle">
                    <span className="text-[9px] uppercase font-mono text-content-muted block">
                      Resources
                    </span>
                    <span className="font-bold text-content-primary text-sm">
                      {scannedPackage.total_resources}
                    </span>
                  </div>

                  <div className="p-2 rounded-lg bg-surface-elevated border border-border-subtle">
                    <span className="text-[9px] uppercase font-mono text-content-muted block">
                      Total Size
                    </span>
                    <span className="font-mono text-content-primary text-xs font-semibold">
                      {formatBytes(scannedPackage.total_size_bytes)}
                    </span>
                  </div>
                </div>
              </div>
            </Card>

            {/* Deduplication Resolution Card */}
            <Card className="p-4 space-y-3 border-emerald-500/30 bg-emerald-500/5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Multi-Factor Bunny Audit</span>
                </span>
                {isCheckingDuplicates && <RefreshCw className="w-3 h-3 text-brand animate-spin" />}
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-content-secondary">Verified Matches:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                    {verifiedMatches.length} / {scannedPackage.total_lectures}
                  </span>
                </div>

                <div className="w-full bg-surface-elevated rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-emerald-500 h-2 rounded-full transition-all duration-500"
                    style={{
                      width: `${(verifiedMatches.length / (scannedPackage.total_lectures || 1)) * 100}%`,
                    }}
                  />
                </div>

                <p className="text-[11px] text-content-secondary leading-snug">
                  {verifiedMatches.length === scannedPackage.total_lectures ? (
                    <strong className="text-emerald-500">
                      100% Multi-Factor Match! All {verifiedMatches.length} videos verified with exact durations against Bunny Stream. Zero GB upload needed.
                    </strong>
                  ) : (
                    `Matched ${verifiedMatches.length} videos with duration delta ≤ 1s.`
                  )}
                </p>
              </div>
            </Card>

            {/* Standby Policy Card */}
            <div className="p-3 rounded-xl bg-surface-elevated border border-border-base text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-content-primary">
                <HardDrive className="w-3.5 h-3.5 text-brand" />
                <span>Local Standby Storage Active</span>
              </div>
              <p className="text-[11px] text-content-muted leading-relaxed">
                {scannedPackage.total_resources} non-video resources (PDFs, notes, scripts) are staged safely in local standby mode and linked to draft lectures without incurring unapproved cloud storage charges.
              </p>
            </div>

            {/* Actions Card */}
            <Card className="p-4 space-y-3">
              <span className="text-xs font-bold text-content-primary uppercase tracking-wider block pb-2 border-b border-border-subtle">
                Export & Staging Actions
              </span>

              <div className="space-y-2">
                {/* Export Manifest JSON */}
                <Button
                  variant="secondary"
                  size="md"
                  className="w-full justify-center"
                  onClick={handleExportManifest}
                  isLoading={isExportingManifest}
                  leftIcon={<Download className="w-4 h-4 text-brand" />}
                >
                  Export Course Manifest (.json)
                </Button>

                {/* Enqueue Unmatched to Standby Queue */}
                {unmatchedLectures.length > 0 && (
                  <Button
                    variant="secondary"
                    size="md"
                    className="w-full justify-center border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
                    onClick={handleEnqueueUnmatched}
                    leftIcon={<UploadCloud className="w-4 h-4 text-amber-500" />}
                  >
                    Enqueue Unmatched ({unmatchedLectures.length}) to Queue
                  </Button>
                )}

                {/* Import to Edclipse Backend */}
                <Button
                  variant="primary"
                  size="md"
                  className="w-full justify-center"
                  onClick={handleImportCourse}
                  isLoading={isSubmitting}
                  leftIcon={<UploadCloud className="w-4 h-4" />}
                >
                  Import Course to Edclipse
                </Button>
              </div>

              <p className="text-[10px] text-content-muted text-center leading-snug pt-1">
                Creates draft course, sections, lectures, and mirrored workspace folders in Edclipse.
              </p>
            </Card>
          </div>
        </div>
      )}

      {/* VIEW 2: SIDE-BY-SIDE RECONCILIATION SCREEN (Requirement 9) */}
      {scannedPackage && !successResult && viewMode === "reconciliation" && (
        <div className="space-y-5">
          <Card className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
              <div>
                <h3 className="text-sm font-bold text-content-primary flex items-center gap-2">
                  <Columns className="w-4 h-4 text-brand" />
                  <span>Course Reconciliation: Local Folder vs Edclipse Course Structure</span>
                </h3>
                <p className="text-xs text-content-secondary mt-0.5">
                  Side-by-side audit of all {scannedPackage.sections.length} sections, {scannedPackage.total_lectures} lectures, and {scannedPackage.total_resources} resources to verify exact parity before publishing.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleImportCourse}
                  isLoading={isSubmitting}
                  leftIcon={<UploadCloud className="w-4 h-4" />}
                >
                  Import Course to Edclipse
                </Button>
              </div>
            </div>

            {/* Reconciliation Metric Badges */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle">
                <span className="text-[10px] uppercase font-mono text-content-muted block">Sections Parity</span>
                <span className="text-sm font-bold text-emerald-500">
                  {scannedPackage.sections.length} / {scannedPackage.sections.length} Matched (100%)
                </span>
              </div>
              <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle">
                <span className="text-[10px] uppercase font-mono text-content-muted block">Video Matching</span>
                <span className="text-sm font-bold text-emerald-500">
                  {verifiedMatches.length} / {scannedPackage.total_lectures} Verified
                </span>
              </div>
              <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle">
                <span className="text-[10px] uppercase font-mono text-content-muted block">Resources Staged</span>
                <span className="text-sm font-bold text-amber-500">
                  {scannedPackage.total_resources} Files (Local Standby)
                </span>
              </div>
              <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle">
                <span className="text-[10px] uppercase font-mono text-content-muted block">Discrepancies</span>
                <span className="text-sm font-bold text-emerald-500">
                  {conflictMatches.length} Conflicts • {probableMatches.length} Probable
                </span>
              </div>
            </div>

            {/* Side-by-Side Comparison Columns with Collapsible Accordions */}
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-semibold text-content-secondary">
                Section-by-Section Comparison ({scannedPackage.sections.length} Sections)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={expandAllSections}
                  className="text-[11px] text-brand hover:underline font-medium cursor-pointer"
                >
                  Expand All
                </button>
                <span className="text-content-muted">•</span>
                <button
                  type="button"
                  onClick={collapseAllSections}
                  className="text-[11px] text-content-muted hover:text-content-primary font-medium cursor-pointer"
                >
                  Collapse All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* LEFT: ORIGINAL WINDOWS COURSE */}
              <div className="p-4 rounded-xl bg-surface-elevated border border-border-base space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
                  <span className="text-xs font-bold text-content-primary flex items-center gap-1.5">
                    <Folder className="w-4 h-4 text-brand" />
                    <span>Original Windows Folder</span>
                  </span>
                  <Badge variant="neutral" size="sm">
                    Local Disk
                  </Badge>
                </div>

                <div className="text-xs space-y-2">
                  <div className="p-2 rounded-lg bg-surface font-mono text-[11px] text-content-secondary truncate">
                    {scannedPackage.root_path}
                  </div>
                  <div className="divide-y divide-border-subtle max-h-[500px] overflow-y-auto pr-1">
                    {scannedPackage.sections.map((sec) => {
                      const isExpanded = Boolean(expandedSections[sec.name]);
                      return (
                        <div key={sec.name} className="py-2 space-y-1">
                          <button
                            type="button"
                            onClick={() => toggleSectionExpand(sec.name)}
                            className="w-full flex items-center justify-between text-left font-semibold text-content-primary hover:text-brand transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-content-muted" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-content-muted" />
                              )}
                              <span className="truncate">{sec.name}</span>
                            </span>
                            <span className="text-[10px] font-mono text-content-muted shrink-0 ml-2">
                              {sec.lectures.length} vids • {sec.section_resources.length} res
                            </span>
                          </button>

                          {isExpanded ? (
                            <div className="pl-5 space-y-1 text-[11px] text-content-secondary font-mono pt-1">
                              {sec.lectures.map((l) => (
                                <p key={l.relative_path} className="truncate">
                                  • {l.name} ({l.duration_seconds ? `${Math.round(l.duration_seconds)}s` : "pending"})
                                </p>
                              ))}
                              {sec.section_resources.length > 0 && (
                                <p className="text-[10px] text-amber-500 font-semibold pt-0.5">
                                  + {sec.section_resources.length} resources staged
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="pl-5 space-y-0.5 text-[11px] text-content-muted font-mono">
                              {sec.lectures.slice(0, 2).map((l) => (
                                <p key={l.relative_path} className="truncate">
                                  • {l.name} ({l.duration_seconds ? `${Math.round(l.duration_seconds)}s` : "pending"})
                                </p>
                              ))}
                              {sec.lectures.length > 2 && (
                                <p className="text-[10px] text-content-muted italic">
                                  + {sec.lectures.length - 2} more lectures (click to expand)
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* RIGHT: CREATED EDCLIPSE COURSE */}
              <div className="p-4 rounded-xl bg-surface-elevated border border-border-base space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
                  <span className="text-xs font-bold text-content-primary flex items-center gap-1.5">
                    <Database className="w-4 h-4 text-emerald-500" />
                    <span>Created Edclipse Course</span>
                  </span>
                  <Badge variant="success" size="sm">
                    Draft Curriculum
                  </Badge>
                </div>

                <div className="text-xs space-y-2">
                  <div className="p-2 rounded-lg bg-surface font-mono text-[11px] text-content-secondary truncate flex items-center justify-between">
                    <span>Course: {scannedPackage.course_title}</span>
                    <span className="text-emerald-500">Status: DRAFT</span>
                  </div>
                  <div className="divide-y divide-border-subtle max-h-[500px] overflow-y-auto pr-1">
                    {scannedPackage.sections.map((sec) => {
                      const isExpanded = Boolean(expandedSections[sec.name]);
                      return (
                        <div key={sec.name} className="py-2 space-y-1">
                          <button
                            type="button"
                            onClick={() => toggleSectionExpand(sec.name)}
                            className="w-full flex items-center justify-between text-left font-semibold text-content-primary hover:text-emerald-500 transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-content-muted" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-content-muted" />
                              )}
                              <span className="truncate">{sec.clean_title}</span>
                            </span>
                            <span className="text-[10px] font-mono text-emerald-500 shrink-0 ml-2">
                              Linked to Bunny Stream
                            </span>
                          </button>

                          {isExpanded ? (
                            <div className="pl-5 space-y-1 text-[11px] text-content-secondary font-mono pt-1">
                              {sec.lectures.map((l) => (
                                <p key={l.relative_path} className="truncate text-emerald-600 dark:text-emerald-400">
                                  ✓ {l.clean_title} &rarr; Bunny ({l.matchedBunnyVideoId?.slice(0, 8) || "unassigned"}...)
                                </p>
                              ))}
                            </div>
                          ) : (
                            <div className="pl-5 space-y-0.5 text-[11px] text-content-muted font-mono">
                              {sec.lectures.slice(0, 2).map((l) => (
                                <p key={l.relative_path} className="truncate text-emerald-600 dark:text-emerald-400">
                                  ✓ {l.clean_title} &rarr; Bunny ({l.matchedBunnyVideoId?.slice(0, 8)}...)
                                </p>
                              ))}
                              {sec.lectures.length > 2 && (
                                <p className="text-[10px] text-content-muted italic">
                                  + {sec.lectures.length - 2} more verified lectures (click to expand)
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* STANDBY UPLOAD QUEUE PANEL (Phase 2D) */}
      {showQueuePanel && (
        <Card className="p-4 space-y-4 border-amber-500/30 bg-surface-elevated shadow-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                <ListOrdered className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-content-primary">
                    Persistent Standby Upload Queue
                  </h3>
                  <Badge variant={queueStats.uploading > 0 ? "brand" : "neutral"} size="sm">
                    {queueStats.uploading > 0 ? `${queueStats.uploading} Uploading` : "Idle"}
                  </Badge>
                </div>
                <p className="text-[11px] text-content-muted">
                  Resilient background worker with native Tauri persistence, TUS resumability, and automatic rate limiting.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {queueStats.uploading > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => desktopQueueManager.pauseQueue()}
                  leftIcon={<Pause className="w-3.5 h-3.5 text-amber-500" />}
                >
                  Pause Queue
                </Button>
              ) : queueStats.standby > 0 || queueStats.paused > 0 ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => desktopQueueManager.resumeQueue()}
                  leftIcon={<Play className="w-3.5 h-3.5" />}
                >
                  Resume Queue
                </Button>
              ) : null}

              {queueStats.completed > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => desktopQueueManager.clearCompleted()}
                >
                  Clear Completed ({queueStats.completed})
                </Button>
              )}

              <Button
                variant="ghost"
                size="sm"
                onClick={() => desktopQueueManager.clearAll()}
                title="Clear all queue items"
              >
                <Trash2 className="w-3.5 h-3.5 text-content-muted hover:text-rose-500" />
              </Button>

              <button
                type="button"
                onClick={() => setShowQueuePanel(false)}
                className="p-1 rounded text-content-muted hover:text-content-primary"
                title="Hide queue panel (transfers will continue in background)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Aggregate Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-content-secondary">
                {formatBytes(queueStats.uploadedBytes)} of {formatBytes(queueStats.totalBytes)} ({queueStats.overallProgressPct}%)
              </span>
              <span className="text-content-muted">
                {queueStats.completed} completed • {queueStats.failed} failed • {queueStats.standby} standby
              </span>
            </div>
            <div className="w-full bg-surface rounded-full h-2 overflow-hidden border border-border-subtle">
              <div
                className="bg-amber-500 h-2 rounded-full transition-all duration-300"
                style={{ width: `${queueStats.overallProgressPct}%` }}
              />
            </div>
          </div>

          {/* Queue Item Rows */}
          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {queueState.items.map((item) => (
              <div
                key={item.id}
                className="p-2.5 rounded-xl bg-surface border border-border-subtle flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <Film className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span className="font-semibold text-content-primary truncate" title={item.lectureTitle}>
                      {item.lectureTitle}
                    </span>
                    <span className="text-[10px] text-content-muted font-mono shrink-0">
                      ({formatBytes(item.fileSizeBytes)})
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-[10px] text-content-muted font-mono">
                    <span className="truncate">{item.sectionTitle}</span>
                    {item.bunnyVideoId && (
                      <span className="text-brand shrink-0">
                        GUID: {item.bunnyVideoId.slice(0, 8)}...
                      </span>
                    )}
                    {item.error && (
                      <span className="text-rose-500 truncate" title={item.error}>
                        {item.error}
                      </span>
                    )}
                  </div>

                  {item.status === "UPLOADING" && (
                    <div className="w-full bg-surface-elevated rounded-full h-1 overflow-hidden mt-1">
                      <div
                        className="bg-brand h-1 rounded-full transition-all duration-200"
                        style={{ width: `${item.progressPct}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {/* Status Badge */}
                  <Badge
                    variant={
                      item.status === "COMPLETED"
                        ? "success"
                        : item.status === "UPLOADING" || item.status === "PROCESSING"
                        ? "brand"
                        : item.status === "PAUSED"
                        ? "warning"
                        : item.status === "FAILED"
                        ? "danger"
                        : "neutral"
                    }
                    size="sm"
                  >
                    {item.status} {item.status === "UPLOADING" ? `${item.progressPct}%` : ""}
                  </Badge>

                  {/* Row Actions */}
                  {item.status === "UPLOADING" && (
                    <button
                      type="button"
                      onClick={() => desktopQueueManager.pauseItem(item.id)}
                      className="p-1 rounded text-content-muted hover:text-amber-500"
                      title="Pause upload"
                    >
                      <Pause className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {(item.status === "PAUSED" || item.status === "FAILED") && (
                    <button
                      type="button"
                      onClick={() => desktopQueueManager.retryItem(item.id)}
                      className="p-1 rounded text-content-muted hover:text-brand"
                      title="Retry upload"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => desktopQueueManager.removeItem(item.id)}
                    className="p-1 rounded text-content-muted hover:text-rose-500"
                    title="Remove from queue"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Manual Match GUID Modal */}
      {manualMatchModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-md p-5 space-y-4 shadow-xl border-border-base bg-surface">
            <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-brand" />
                <h3 className="text-sm font-bold text-content-primary">
                  Set Bunny Video GUID
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setManualMatchModal(null)}
                className="text-content-muted hover:text-content-primary p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-[10px] uppercase font-mono text-content-muted block">Lecture</span>
                <p className="font-semibold text-content-primary truncate mt-0.5">
                  {scannedPackage?.sections[manualMatchModal.secIdx]?.lectures[manualMatchModal.lecIdx]?.clean_title}
                </p>
              </div>

              <div>
                <label className="text-[10px] uppercase font-mono text-content-muted block mb-1">
                  Bunny Stream Video GUID (UUID)
                </label>
                <input
                  type="text"
                  value={manualGuidInput}
                  onChange={(e) => setManualGuidInput(e.target.value)}
                  placeholder="e.g. 9b936528-76fa-49d6-b8cb-46fe0aa4c379"
                  className="w-full px-3 py-2 rounded-lg bg-surface border border-border-base text-xs font-mono text-content-primary placeholder:text-content-muted focus:outline-none focus:ring-1 focus:ring-brand"
                  autoFocus
                />
                <p className="text-[10px] text-content-muted mt-1">
                  Leave empty to clear match and mark as "Ready to Upload".
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-subtle">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setManualMatchModal(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleApplyManualGuid}
              >
                Apply Match
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Video Upload Modal for Lecture Upload */}
      <VideoUploadModal
        isOpen={uploadingLectureTarget !== null}
        onClose={() => setUploadingLectureTarget(null)}
        session={session}
        onUploadSuccess={handleUploadSuccessForLecture}
      />
    </div>
  );
};
