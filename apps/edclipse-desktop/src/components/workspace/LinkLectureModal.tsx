import React, { useState, useEffect } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import {
  Link as LinkIcon,
  BookOpen,
  AlertTriangle,
  Info,
} from "lucide-react";
import {
  DesktopSession,
  UnifiedAssetItem,
  CurriculumCourseItem,
} from "../../types";
import {
  fetchCurriculumCourses,
  linkAssetToLecture,
} from "../../services/desktopWorkspace";

export interface LinkLectureModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: DesktopSession | null;
  asset: UnifiedAssetItem | null;
  onLinkSuccess: () => void;
}

const ROLE_OPTIONS = [
  { value: "PRIMARY_VIDEO", label: "🎬 Primary Video (Main Lecture Content)" },
  { value: "ATTACHMENT_PDF", label: "📄 Lecture Slides / Document (PDF)" },
  { value: "EXERCISE_ZIP", label: "📦 Exercise Files / Code Archive (ZIP)" },
  { value: "NOTE", label: "📝 Supplementary Notes & Transcripts" },
];

export const LinkLectureModal: React.FC<LinkLectureModalProps> = ({
  isOpen,
  onClose,
  session,
  asset,
  onLinkSuccess,
}) => {
  const [courses, setCourses] = useState<CurriculumCourseItem[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [selectedLectureId, setSelectedLectureId] = useState<string>("");
  const [selectedRole, setSelectedRole] = useState<string>(
    asset?.assetType === "VIDEO" ? "PRIMARY_VIDEO" : "ATTACHMENT_PDF"
  );
  const [isDownloadable, setIsDownloadable] = useState<boolean>(asset?.assetType !== "VIDEO");
  const [studentVisibility, setStudentVisibility] = useState<boolean>(true);

  const [isLoadingCourses, setIsLoadingCourses] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch curriculum structure when opened
  useEffect(() => {
    async function loadCurriculum() {
      if (!isOpen || !session) return;
      setIsLoadingCourses(true);
      setError(null);
      try {
        const res = await fetchCurriculumCourses(session);
        setCourses(res.courses || []);
        if (res.courses && res.courses.length > 0) {
          setSelectedCourseId(res.courses[0].id);
        }
      } catch (err: any) {
        setError(err.message || "Failed to load courses.");
      } finally {
        setIsLoadingCourses(false);
      }
    }
    loadCurriculum();
  }, [isOpen, session]);

  if (!asset) return null;

  // Selected course object
  const activeCourse = courses.find((c) => c.id === selectedCourseId);

  // Flatten lectures in the selected course
  const lectureOptions: { value: string; label: string }[] = [];
  if (activeCourse && activeCourse.sections) {
    for (const section of activeCourse.sections) {
      if (section.lectures && section.lectures.length > 0) {
        for (const lecture of section.lectures) {
          lectureOptions.push({
            value: lecture.id,
            label: `${section.title} ── ${lecture.title}`,
          });
        }
      }
    }
  }

  // Auto-select first lecture if available and not selected
  if (!selectedLectureId && lectureOptions.length > 0) {
    setSelectedLectureId(lectureOptions[0].value);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLectureId || !session) {
      setError("Please select a target lecture.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await linkAssetToLecture(session, {
        assetId: asset.id,
        lectureId: selectedLectureId,
        role: selectedRole,
        isDownloadable,
        studentVisibility,
      });
      onLinkSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to link asset to lecture.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const courseSelectOptions = courses.map((c) => ({
    value: c.id,
    label: `📚 ${c.title}`,
  }));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Link Asset to Curriculum Lecture"
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs select-none">
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Hero banner highlighting decoupling */}
        <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-subtle flex items-start gap-2.5">
          <Info className="w-4 h-4 text-brand shrink-0 mt-0.5" />
          <div className="space-y-1 text-content-secondary">
            <p className="font-semibold text-content-primary">
              Decoupled Curriculum Architecture:
            </p>
            <p>
              Linking &quot;{asset.title}&quot; references it in the lecture syllabus.
              The asset remains independently preserved in your Course Workspace without duplicating files or disrupting folder placements.
            </p>
          </div>
        </div>

        {/* Course Selector */}
        <div>
          <label className="block text-xs font-semibold text-content-primary mb-1.5 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-brand" />
            <span>Target Course</span>
          </label>
          <Select
            value={selectedCourseId}
            onChange={(e) => {
              setSelectedCourseId(e.target.value);
              setSelectedLectureId("");
            }}
            options={courseSelectOptions}
            disabled={isLoadingCourses || isSubmitting || courseSelectOptions.length === 0}
          />
          {courses.length === 0 && !isLoadingCourses && (
            <p className="mt-1 text-xs text-content-muted italic">
              No courses found in database.
            </p>
          )}
        </div>

        {/* Section & Lecture Cascading Selector */}
        <div>
          <label className="block text-xs font-semibold text-content-primary mb-1.5 flex items-center gap-1.5">
            <LinkIcon className="w-3.5 h-3.5 text-emerald-400" />
            <span>Target Syllabus Lecture</span>
          </label>
          <Select
            value={selectedLectureId}
            onChange={(e) => setSelectedLectureId(e.target.value)}
            options={lectureOptions}
            disabled={isLoadingCourses || isSubmitting || lectureOptions.length === 0}
          />
          {lectureOptions.length === 0 && selectedCourseId && (
            <p className="mt-1 text-xs text-content-muted italic">
              This course does not have any lectures yet.
            </p>
          )}
        </div>

        {/* Role Selector */}
        <div>
          <label className="block text-xs font-semibold text-content-primary mb-1.5">
            Asset Relationship Role
          </label>
          <Select
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
            options={ROLE_OPTIONS}
            disabled={isSubmitting}
          />
        </div>

        {/* Options / Toggles */}
        <div className="p-3 rounded-xl bg-surface border border-border-base space-y-2.5">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={studentVisibility}
              onChange={(e) => setStudentVisibility(e.target.checked)}
              disabled={isSubmitting}
              className="rounded border-border-base text-brand focus:ring-brand"
            />
            <div>
              <span className="font-semibold text-content-primary">Visible to Students</span>
              <p className="text-[10px] text-content-muted">
                Display this resource on the student learning portal syllabus.
              </p>
            </div>
          </label>

          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isDownloadable}
              onChange={(e) => setIsDownloadable(e.target.checked)}
              disabled={isSubmitting}
              className="rounded border-border-base text-brand focus:ring-brand"
            />
            <div>
              <span className="font-semibold text-content-primary">Downloadable Asset</span>
              <p className="text-[10px] text-content-muted">
                Allow students to download the offline file (e.g. PDFs, notes, or starter code).
              </p>
            </div>
          </label>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-border-subtle">
          <Button
            variant="ghost"
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={!selectedLectureId || isSubmitting}
          >
            <LinkIcon className="w-3.5 h-3.5 mr-1.5" />
            <span>{isSubmitting ? "Linking..." : "Confirm Lecture Link"}</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
};
