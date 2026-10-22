"use client";

import React, { useState } from "react";
import { AlertTriangle, Archive, X, ArrowRight, Layers } from "lucide-react";

interface TeamArchiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  team: any | null;
  otherTeams: any[];
  onArchived: () => void;
}

export function TeamArchiveModal({
  isOpen,
  onClose,
  team,
  otherTeams,
  onArchived,
}: TeamArchiveModalProps) {
  const [resolution, setResolution] = useState<"UNASSIGN" | "TRANSFER">("UNASSIGN");
  const [transferTeamId, setTransferTeamId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !team) return null;

  const openTicketsCount = team.openTicketsCount || 0;

  const handleArchive = async () => {
    if (openTicketsCount > 0 && resolution === "TRANSFER" && !transferTeamId) {
      setError("Please select a target team to receive transferred tickets.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff/teams", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ARCHIVE_TEAM",
          teamId: team.id,
          activeTicketResolution: resolution,
          transferTeamId: resolution === "TRANSFER" ? transferTeamId : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to archive team");
      onArchived();
      onClose();
    } catch (err: any) {
      setError(err.message || "Archival failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl shadow-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200 pb-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-300">
              <Archive className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-stone-900 dark:text-white text-base">Archive Operational Team</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">{team.name} ({team.code})</p>
            </div>
          </div>
          <button onClick={onClose} className="text-stone-500 dark:text-stone-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs">
            {error}
          </div>
        )}

        {openTicketsCount > 0 ? (
          <div className="space-y-3 text-xs">
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 flex items-start space-x-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong>Active Ticket Workload Detected:</strong> This team currently has{" "}
                <span className="font-bold underline">{openTicketsCount}</span> open ticket(s). Choose how to route these tickets before archiving:
              </div>
            </div>

            <div className="space-y-2">
              <label
                className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                  resolution === "UNASSIGN" ? "dark:bg-purple-950/20 bg-purple-50 border-purple-500 text-purple-950 dark:text-purple-100"
                    : "dark:bg-[#12121a] bg-stone-50 dark:border-[#272732] border-stone-200 text-stone-500 dark:text-stone-400"
                }`}
              >
                <div>
                  <div className="font-semibold">Unassign from Team</div>
                  <div className="text-[11px] text-stone-400 dark:text-stone-500">Tickets remain in unassigned general queue</div>
                </div>
                <input
                  type="radio"
                  name="ticketResolution"
                  checked={resolution === "UNASSIGN"}
                  onChange={() => setResolution("UNASSIGN")}
                  className="text-purple-600"
                />
              </label>

              <label
                className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                  resolution === "TRANSFER" ? "dark:bg-purple-950/20 bg-purple-50 border-purple-500 text-purple-950 dark:text-purple-100"
                    : "dark:bg-[#12121a] bg-stone-50 dark:border-[#272732] border-stone-200 text-stone-500 dark:text-stone-400"
                }`}
              >
                <div>
                  <div className="font-semibold">Transfer to Another Team</div>
                  <div className="text-[11px] text-stone-400 dark:text-stone-500">Move all tickets to another active team queue</div>
                </div>
                <input
                  type="radio"
                  name="ticketResolution"
                  checked={resolution === "TRANSFER"}
                  onChange={() => setResolution("TRANSFER")}
                  className="text-purple-600"
                />
              </label>
            </div>

            {resolution === "TRANSFER" && (
              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Target Team</label>
                <select
                  value={transferTeamId}
                  onChange={(e) => setTransferTeamId(e.target.value)}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 text-xs focus:outline-none focus:border-purple-500"
                >
                  <option value="">Select destination team...</option>
                  {otherTeams
                    .filter((t) => t.id !== team.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.code})
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-stone-500 dark:text-stone-400">
            This team has no active open tickets. Archiving will hide it from operational dispatch while preserving historical logs.
          </p>
        )}

        <div className="flex items-center justify-end space-x-2 pt-3 border-t dark:border-[#272732] border-stone-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-stone-500 dark:text-stone-400 hover:text-white text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleArchive}
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition disabled:opacity-50"
          >
            {submitting ? "Archiving..." : "Confirm Archival"}
          </button>
        </div>
      </div>
    </div>
  );
}
