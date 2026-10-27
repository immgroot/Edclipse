"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Shield,
  Sliders,
  Check,
  AlertTriangle,
  Lock,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Layers,
  CheckCircle2,
} from "lucide-react";

interface RolePreset {
  id: string;
  name: string;
  code: string;
  branchCode: string;
  description: string;
  defaultPermissions: string[];
}

const STARTER_PRESETS: RolePreset[] = [
  {
    id: "preset-tier2-support",
    name: "Tier-2 Senior Support Specialist",
    code: "SENIOR_SUPPORT_SPECIALIST_CUSTOM",
    branchCode: "SUPPORT",
    description: "Senior frontline technician authorized for complex ticket triage, escalations, and internal notes.",
    defaultPermissions: [
      "support.view",
      "support.reply",
      "support.assign",
      "support.reassign",
      "support.escalate",
      "support.notes",
      "support.status",
    ],
  },
  {
    id: "preset-billing-specialist",
    name: "Billing & Refund Specialist",
    code: "BILLING_REFUND_SPECIALIST",
    branchCode: "FINANCE",
    description: "Finance branch agent handling refund triage, transaction reviews, and ledger reporting.",
    defaultPermissions: [
      "finance.view",
      "finance.reports",
      "wallet.view",
      "wallet.adjust_minor",
    ],
  },
  {
    id: "preset-compliance-officer",
    name: "Audit & Compliance Officer",
    code: "AUDIT_COMPLIANCE_OFFICER",
    branchCode: "AUDIT",
    description: "Compliance officer reviewing administrative audit trails and security session posture.",
    defaultPermissions: [
      "audit.view",
      "audit.export",
      "security.view",
    ],
  },
];

interface CustomRoleBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  branches: any[];
  roles: any[];
  allPermissions: any[];
  branchCeilings: Record<string, string[]>;
  ownerOnlyPermissions: string[];
  onSuccess: () => void;
}

export function CustomRoleBuilderModal({
  isOpen,
  onClose,
  branches,
  roles,
  allPermissions,
  branchCeilings,
  ownerOnlyPermissions,
  onSuccess,
}: CustomRoleBuilderModalProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [branchId, setBranchId] = useState("");
  const [parentRoleId, setParentRoleId] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setError(null);
      setName("");
      setCode("");
      setDescription("");
      if (branches.length > 0) {
        setBranchId(branches[0].id);
      }
      setParentRoleId("");
      setSelectedPermissions([]);
    }
  }, [isOpen, branches]);

  if (!isOpen) return null;

  const currentBranch = branches.find((b) => b.id === branchId) || branches[0];
  const activeCeiling: string[] = currentBranch ? (branchCeilings[currentBranch.code] || currentBranch.ceiling || []) : [];

  const handleApplyPreset = (preset: RolePreset) => {
    setName(preset.name);
    setCode(preset.code);
    setDescription(preset.description);
    const matchedBranch = branches.find((b) => b.code === preset.branchCode);
    if (matchedBranch) {
      setBranchId(matchedBranch.id);
      const branchCeilingList = branchCeilings[preset.branchCode] || matchedBranch.ceiling || [];
      const safePerms = preset.defaultPermissions.filter((p) => branchCeilingList.includes(p));
      setSelectedPermissions(safePerms);
    } else {
      setSelectedPermissions(preset.defaultPermissions);
    }
  };

  const togglePermission = (permKey: string) => {
    if (ownerOnlyPermissions.includes(permKey)) return;
    if (!activeCeiling.includes(permKey)) return;

    if (selectedPermissions.includes(permKey)) {
      setSelectedPermissions(selectedPermissions.filter((p) => p !== permKey));
    } else {
      setSelectedPermissions([...selectedPermissions, permKey]);
    }
  };

  const handleCreateRole = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim().toUpperCase().replace(/\s+/g, "_"),
          description: description.trim(),
          branchId,
          parentRoleId: parentRoleId || null,
          defaultPermissions: selectedPermissions,
        }),
      });

      const resJson = await res.json();
      if (!res.ok) {
        throw new Error(resJson.error || "Failed to create custom role");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-3xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-300">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900 dark:text-white">Custom Role Builder</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Create tailored organizational roles bounded strictly by Branch Ceilings
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-500 dark:text-stone-400 hover:text-white hover:dark:bg-[#181824] hover:bg-stone-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper Progress */}
        <div className="px-6 py-3 border-b dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white flex items-center justify-between text-xs">
          {[
            { stepNum: 1, label: "Role Identity" },
            { stepNum: 2, label: "Branch & Hierarchy" },
            { stepNum: 3, label: "Permissions Baseline" },
            { stepNum: 4, label: "Review & Confirm" },
          ].map((s) => {
            const isCurrent = step === s.stepNum;
            const isDone = step > s.stepNum;
            return (
              <div key={s.stepNum} className="flex items-center space-x-2">
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] ${
                    isDone
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      : isCurrent
                      ? "bg-purple-600 text-white font-semibold"
                      : "dark:bg-[#181824] bg-stone-100 text-stone-400 dark:text-stone-500"
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5" /> : s.stepNum}
                </span>
                <span className={isCurrent ? "font-bold text-stone-900 dark:text-white" : "text-stone-400 dark:text-stone-500"}>
                  {s.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Presets Quick Fill (Shown on Step 1) */}
        {step === 1 && (
          <div className="mx-6 mt-4 p-3 bg-purple-950/20 border border-purple-900/30 rounded-xl space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-300">
              <Sparkles className="w-4 h-4 text-purple-400" />
              <span>Or Quick-Fill from Starter Presets:</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {STARTER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className="p-2.5 rounded-lg dark:bg-[#12121a] bg-white hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-200 text-left transition group"
                >
                  <div className="font-semibold text-stone-800 dark:text-stone-200 text-xs group-hover:text-purple-300">
                    {preset.name}
                  </div>
                  <div className="text-[10px] text-stone-400 dark:text-stone-500 font-mono mt-0.5">{preset.branchCode}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: IDENTITY */}
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">Role Title / Display Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Senior Billing Specialist"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 text-xs focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  Unique System Code * (Uppercase, snake_case)
                </label>
                <input
                  type="text"
                  placeholder="e.g. SENIOR_BILLING_SPECIALIST"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, "_"))}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 font-mono text-xs focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">Operational Description</label>
                <textarea
                  rows={3}
                  placeholder="Describe the operational responsibilities and scope of this role..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 text-xs focus:outline-none focus:border-purple-500"
                />
              </div>
            </div>
          )}

          {/* STEP 2: BRANCH & HIERARCHY */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">Administrative Branch *</label>
                <select
                  value={branchId}
                  onChange={(e) => {
                    const newBranchId = e.target.value;
                    setBranchId(newBranchId);
                    const b = branches.find((item) => item.id === newBranchId);
                    if (b) {
                      const ceil = branchCeilings[b.code] || b.ceiling || [];
                      // Filter currently selected permissions so none violate the new branch's ceiling
                      setSelectedPermissions((prev) => prev.filter((p) => ceil.includes(p)));
                    }
                  }}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 text-xs focus:outline-none focus:border-purple-500"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code}) - {b.roles?.length || 0} existing roles
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">
                  Ceiling boundary: Any permissions outside this branch's hard ceiling will be strictly disabled.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  Supervisor Role in Hierarchy (Optional)
                </label>
                <select
                  value={parentRoleId}
                  onChange={(e) => setParentRoleId(e.target.value)}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 text-xs focus:outline-none focus:border-purple-500"
                >
                  <option value="">No Direct Parent Role (Root Level in Branch)</option>
                  {roles
                    .filter((r) => r.branchId === branchId || !r.branchId)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.code})
                      </option>
                    ))}
                </select>
                <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">
                  Establishes supervisory chain of reporting and delegation evaluation hierarchy.
                </p>
              </div>
            </div>
          )}

          {/* STEP 3: PERMISSIONS BASELINE */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="p-3 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200 text-xs text-stone-500 dark:text-stone-400 flex items-center justify-between">
                <span>
                  Branch Ceiling for <strong className="text-white">{currentBranch?.name}</strong>: {activeCeiling.length} permissions allowed
                </span>
                <span className="font-mono text-purple-300 font-bold">
                  {selectedPermissions.length} selected
                </span>
              </div>

              <div className="divide-y dark:divide-[#272732] divide-stone-200 max-h-80 overflow-y-auto border dark:border-[#272732] border-stone-200 rounded-xl dark:bg-[#12121a] bg-white">
                {allPermissions.map((perm) => {
                  const isOwnerOnly = ownerOnlyPermissions.includes(perm.key);
                  const isWithinCeiling = activeCeiling.includes(perm.key);
                  const isChecked = selectedPermissions.includes(perm.key);
                  const isDisabled = isOwnerOnly || !isWithinCeiling;

                  return (
                    <div
                      key={perm.key}
                      onClick={() => !isDisabled && togglePermission(perm.key)}
                      className={`p-3 flex items-center justify-between transition ${
                        isDisabled
                          ? "opacity-40 cursor-not-allowed dark:bg-[#181824] bg-stone-50/40"
                          : "hover:dark:bg-[#181824] hover:bg-stone-100/30 cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={isDisabled}
                          onChange={() => {}}
                          className="w-4 h-4 rounded text-purple-600 focus:ring-0 focus:ring-offset-0 dark:bg-[#12121a] bg-stone-50 dark:border-[#272732] border-stone-300"
                        />
                        <div>
                          <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">{perm.label}</div>
                          <div className="text-[10px] text-stone-400 dark:text-stone-500 font-mono">{perm.key}</div>
                        </div>
                      </div>

                      {isOwnerOnly ? (
                        <span className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 text-[10px] font-mono border border-purple-500/20 flex items-center gap-1">
                          <Lock className="w-3 h-3" /> OWNER ONLY
                        </span>
                      ) : !isWithinCeiling ? (
                        <span className="px-2 py-0.5 rounded bg-red-500/10 text-red-400 text-[10px] font-mono border border-red-500/20 flex items-center gap-1">
                          <Lock className="w-3 h-3" /> Restricted by branch ceiling
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-emerald-400">Within Ceiling</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 4: REVIEW & CONFIRM */}
          {step === 4 && (
            <div className="space-y-4 text-xs">
              <div className="p-4 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200 space-y-3">
                <h3 className="font-bold text-white text-sm">Role Summary & Ceiling Review</h3>
                <div className="grid grid-cols-2 gap-2 text-stone-500 dark:text-stone-400">
                  <div>Role Name: <strong className="text-stone-800 dark:text-stone-200">{name}</strong></div>
                  <div>Code: <strong className="text-stone-800 dark:text-stone-200 font-mono">{code}</strong></div>
                  <div>Branch: <strong className="text-stone-800 dark:text-stone-200">{currentBranch?.name}</strong></div>
                  <div>
                    Supervisor:{" "}
                    <strong className="text-stone-800 dark:text-stone-200">
                      {roles.find((r) => r.id === parentRoleId)?.name || "Direct Branch Administrator"}
                    </strong>
                  </div>
                </div>
                {description && <div className="text-stone-500 dark:text-stone-400 italic">"{description}"</div>}
              </div>

              <div className="p-4 bg-purple-950/20 rounded-xl border border-purple-900/30 space-y-2">
                <div className="font-semibold text-purple-300">
                  Default Permissions Baseline ({selectedPermissions.length}):
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                  {selectedPermissions.map((p) => (
                    <span
                      key={p}
                      className="px-2 py-0.5 rounded bg-purple-900/40 text-purple-200 border border-purple-700/40 font-mono text-[10px]"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>

              <div className="p-3 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200 text-stone-500 dark:text-stone-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  All selected permissions strictly validated against Branch Ceiling: <strong>{currentBranch?.code}</strong>.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white flex items-center justify-between">
          <div>
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((step - 1) as any)}
                className="px-3.5 py-2 rounded-xl dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
            )}
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-stone-500 dark:text-stone-400 hover:text-white text-xs font-semibold transition"
            >
              Cancel
            </button>

            {step < 4 ? (
              <button
                type="button"
                onClick={() => {
                  if (step === 1 && (!name.trim() || !code.trim())) {
                    setError("Role name and code are required.");
                    return;
                  }
                  setError(null);
                  setStep((step + 1) as any);
                }}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                Continue <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCreateRole}
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
              >
                {submitting ? "Creating Role..." : "Create & Deploy Role"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
