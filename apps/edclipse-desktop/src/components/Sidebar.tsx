import React, { useState, useEffect } from "react";
import {
  LayoutDashboard,
  Subtitles,
  Cpu,
  Clock,
  Activity,
  Settings,
  Info,
  Compass,
  ShieldCheck,
  Video,
  BookOpen,
  Users,
  CreditCard,
  Building2,
  AlertTriangle,
  FileText,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  FolderTree,
  FolderInput,
  GraduationCap,
  ListOrdered,
  Layers,
  LifeBuoy,
} from "lucide-react";
import {
  ActiveView,
  HardwareInfo,
  DesktopSession,
  DesktopAuthState,
} from "../types";
import { Badge } from "./ui/Badge";
import { DesktopSymbol } from "./brand/DesktopLogo";

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  hardware: HardwareInfo | null;
  session: DesktopSession | null;
  authState: DesktopAuthState;
  onOpenAuth: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

interface NavItemDef {
  id: ActiveView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  badgeVariant?: "brand" | "success" | "warning" | "danger" | "info" | "neutral";
  isPlaceholder?: boolean;
  requiredCapability?: string;
}

interface NavGroupDef {
  title: string;
  items: NavItemDef[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  hardware,
  session,
  authState,
  onOpenAuth,
  isCollapsed,
  onToggleCollapse,
}) => {
  const isAuthenticated = authState === "AUTHENTICATED" && session !== null;
  const isCourseViewActive = ["workspace", "videos", "curriculum", "importer"].includes(activeView);
  const [isCoursesExpanded, setIsCoursesExpanded] = useState<boolean>(true);

  // Dynamic inference badge (never hardcoding specific GPU model as universal requirement)
  const isGpu = Boolean(hardware?.gpu_detected && hardware?.gpu_verified);
  const gpuBadge = isGpu
    ? hardware?.gpu_name?.includes("RTX")
      ? "RTX"
      : "CUDA"
    : "CPU";

  // Auto-expand courses group if a course subview is active
  useEffect(() => {
    if (isCourseViewActive) {
      setIsCoursesExpanded(true);
    }
  }, [isCourseViewActive]);

  const courseSubItems: NavItemDef[] = [
    {
      id: "curriculum",
      label: "All Courses",
      icon: BookOpen,
      badge: "D3.5",
      badgeVariant: "brand",
      requiredCapability: "content.curriculum.view",
    },
    {
      id: "videos",
      label: "Media Library",
      icon: Video,
      badge: "Live",
      badgeVariant: "brand",
      requiredCapability: "content.curriculum.video.browse",
    },
    {
      id: "workspace",
      label: "Course Workspace",
      icon: FolderTree,
      badge: "D3.4",
      badgeVariant: "brand",
      requiredCapability: "content.curriculum.view",
    },
    {
      id: "importer",
      label: "Smart Course Importer",
      icon: FolderInput,
      badge: "D3.5",
      badgeVariant: "brand",
      requiredCapability: "content.curriculum.sections.create",
    },
  ];

  const navGroups: NavGroupDef[] = [
    {
      title: "HOME",
      items: [
        { id: "overview", label: "Dashboard", icon: LayoutDashboard },
        { id: "activity", label: "Activity", icon: Activity },
      ],
    },
    {
      title: "CONTENT MANAGEMENT",
      items: [
        {
          id: "studio",
          label: "AI Subtitle Studio",
          icon: Subtitles,
          badge: gpuBadge,
          badgeVariant: isGpu ? "success" : "neutral",
        },
        { id: "queue", label: "Subtitle Queue", icon: ListOrdered },
        { id: "models", label: "AI Model Manager", icon: Layers },
        { id: "history", label: "Transcription History", icon: Clock },
      ],
    },
    {
      title: "PLATFORM MANAGEMENT",
      items: [
        {
          id: "support",
          label: "Support Desk",
          icon: LifeBuoy,
          badge: "SSO",
          badgeVariant: "brand",
          requiredCapability: "support.ticket.view",
        },
        {
          id: "payments",
          label: "Payments & Invoices",
          icon: CreditCard,
          badge: "Native",
          badgeVariant: "brand",
          requiredCapability: "commerce.payments.view",
        },
        {
          id: "reconciliation",
          label: "Bank Reconciliation",
          icon: Building2,
          badge: "Native",
          badgeVariant: "brand",
          requiredCapability: "commerce.payments.view",
        },
        {
          id: "dlq",
          label: "Payment DLQ",
          icon: AlertTriangle,
          badge: "Native",
          badgeVariant: "brand",
          requiredCapability: "commerce.payments.view",
        },
        {
          id: "access-matrix",
          label: "Access Matrix",
          icon: Layers,
          badge: "Native",
          badgeVariant: "brand",
          requiredCapability: "staff.roster.view",
        },
        {
          id: "health",
          label: "System Health",
          icon: Activity,
          badge: "SSO",
          badgeVariant: "brand",
          requiredCapability: "system.health.view",
        },
        {
          id: "students",
          label: "Students",
          icon: Users,
          badge: "Proposed",
          badgeVariant: "warning",
          isPlaceholder: true,
          requiredCapability: "users.directory.view",
        },
        {
          id: "auth",
          label: "Staff & Permissions",
          icon: ShieldCheck,
          badge: isAuthenticated ? (session?.isSimulated ? "Simulated" : "Connected") : "Sign In",
          badgeVariant: isAuthenticated ? (session?.isSimulated ? "warning" : "success") : "brand",
        },
        {
          id: "audit",
          label: "Audit Logs",
          icon: FileText,
          badge: "Native",
          badgeVariant: "brand",
          requiredCapability: "security.audit.view",
        },
      ],
    },
    {
      title: "SYSTEM",
      items: [
        { id: "hardware", label: "Hardware & Resources", icon: Cpu },
        { id: "settings", label: "Settings", icon: Settings },
        { id: "roadmap", label: "Product Roadmap", icon: Compass, badge: "D1–D6", badgeVariant: "neutral" },
        { id: "about", label: "About & Credits", icon: Info },
      ],
    },
  ];

  return (
    <aside
      className={`${
        isCollapsed ? "w-16" : "w-64"
      } bg-surface border-r border-border-base flex flex-col justify-between shrink-0 select-none transition-all duration-200 z-20`}
    >
      {/* Top Header / Brand */}
      <div>
        <div className="h-12 px-3 border-b border-border-subtle flex items-center justify-between gap-2">
          <div
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            onClick={() => onSelectView("overview")}
          >
            <div className="w-7 h-7 rounded-lg bg-surface-elevated border border-border-base flex items-center justify-center shadow-md shadow-brand/10 shrink-0">
              <DesktopSymbol size={18} />
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-xs tracking-wider text-content-primary uppercase">
                    Edclipse
                  </span>
                  <span className="px-1 py-0.2 rounded bg-brand/10 text-brand text-[9px] font-mono font-bold">
                    Control
                  </span>
                </div>
                <p className="text-[10px] text-content-muted truncate">Desktop Center</p>
              </div>
            )}
          </div>

          <button
            onClick={onToggleCollapse}
            className="p-1 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand transition-colors cursor-pointer"
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Scrollable Navigation Items */}
        <div className="p-2 space-y-4 max-h-[calc(100vh-130px)] overflow-y-auto">
          {navGroups.map((group, gIdx) => (
            <div key={gIdx} className="space-y-1">
              {!isCollapsed && (
                <div className="px-2.5 py-1 text-[10px] font-bold tracking-wider text-content-muted uppercase">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {group.title === "CONTENT MANAGEMENT" && (
                  <div className="space-y-0.5 mb-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (isCollapsed) {
                          onToggleCollapse();
                          setIsCoursesExpanded(true);
                        } else {
                          setIsCoursesExpanded((prev) => !prev);
                        }
                      }}
                      className={`w-full flex items-center ${
                        isCollapsed ? "justify-center px-0 py-2.5" : "justify-between px-2.5 py-2"
                      } rounded-xl text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand cursor-pointer ${
                        isCourseViewActive
                          ? "bg-brand/15 text-brand font-semibold border border-brand/30 shadow-xs"
                          : "text-content-secondary hover:text-content-primary hover:bg-surface-elevated border border-transparent"
                      }`}
                      title={isCollapsed ? "Courses" : undefined}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GraduationCap
                          className={`w-4 h-4 shrink-0 ${
                            isCourseViewActive ? "text-brand" : "text-content-muted"
                          }`}
                        />
                        {!isCollapsed && <span className="truncate">My Courses</span>}
                      </div>

                      {!isCollapsed && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge variant="brand" size="sm">
                            Core
                          </Badge>
                          {isCoursesExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-content-muted" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-content-muted" />
                          )}
                        </div>
                      )}
                    </button>

                    {/* Expandable Courses Sub-menu */}
                    {!isCollapsed && isCoursesExpanded && (
                      <div className="pl-4 ml-2.5 border-l border-border-subtle/80 space-y-0.5 mt-0.5 mb-1.5">
                        {courseSubItems.map((subItem) => {
                          const SubIcon = subItem.icon;
                          const isSubActive = activeView === subItem.id;
                          return (
                            <button
                              key={subItem.id}
                              type="button"
                              onClick={() => onSelectView(subItem.id)}
                              className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-medium transition-all duration-150 cursor-pointer ${
                                isSubActive
                                  ? "bg-brand/15 text-brand font-semibold shadow-xs border border-brand/30"
                                  : "text-content-secondary hover:text-content-primary hover:bg-surface-elevated border border-transparent"
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isSubActive ? "text-brand" : "text-content-muted"
                                  }`}
                                />
                                <span className="truncate text-[11.5px]">{subItem.label}</span>
                              </div>
                              {subItem.badge && (
                                <Badge
                                  variant={subItem.badgeVariant || "neutral"}
                                  size="sm"
                                  className="shrink-0 text-[10px] py-0 px-1.5"
                                >
                                  {subItem.badge}
                                </Badge>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;

                  return (
                    <button
                      key={item.id}
                      onClick={() => onSelectView(item.id)}
                      className={`w-full flex items-center ${
                        isCollapsed ? "justify-center px-0 py-2.5" : "justify-between px-2.5 py-2"
                      } rounded-xl text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand cursor-pointer ${
                        isActive
                          ? "bg-brand/15 text-brand dark:text-violet-300 font-semibold border border-brand/30 shadow-xs"
                          : "text-content-secondary hover:text-content-primary hover:bg-surface-elevated border border-transparent"
                      }`}
                      title={isCollapsed ? item.label : undefined}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? "text-brand" : "text-content-muted"
                          }`}
                        />
                        {!isCollapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </div>

                      {!isCollapsed && item.badge && (
                        <Badge
                          variant={item.badgeVariant || "neutral"}
                          size="sm"
                          className="shrink-0"
                        >
                          {item.badge}
                        </Badge>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Profile Pill */}
      <div className="p-2 border-t border-border-subtle bg-surface-elevated/40">
        {isAuthenticated ? (
          <div
            onClick={onOpenAuth}
            className={`w-full flex items-center ${
              isCollapsed ? "justify-center p-2" : "gap-2.5 p-2"
            } rounded-xl bg-surface border border-border-base hover:border-brand/40 transition-all cursor-pointer`}
            title={`Signed in as ${session?.user.name} (${session?.user.role})`}
          >
            <div className="w-7 h-7 rounded-lg bg-brand/20 text-brand flex items-center justify-center font-bold text-xs shrink-0">
              {session?.user.name.charAt(0).toUpperCase()}
            </div>
            {!isCollapsed && (
              <div className="min-w-0 flex-1 text-left">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-content-primary truncate">
                    {session?.user.name}
                  </span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      session?.isSimulated ? "bg-amber-500" : "bg-emerald-500"
                    }`}
                  />
                </div>
                <p className="text-[10px] text-content-muted truncate font-mono">
                  {session?.isSimulated ? `${session?.user.role} (Simulated)` : session?.user.role}
                </p>
              </div>
            )}
          </div>
        ) : (
          <button
            onClick={onOpenAuth}
            className={`w-full flex items-center ${
              isCollapsed ? "justify-center p-2" : "justify-center gap-2 px-3 py-2"
            } rounded-xl bg-surface hover:bg-surface-elevated text-brand border border-brand/30 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand transition-all cursor-pointer`}
            title="Sign in with Edclipse Staff Account"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {!isCollapsed && <span>Staff Sign In</span>}
          </button>
        )}
      </div>
    </aside>
  );
};
