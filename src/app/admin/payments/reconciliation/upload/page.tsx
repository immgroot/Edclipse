"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Upload,
  Building2,
  FileText,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Eye,
  RefreshCw,
  X,
  ShieldAlert,
  Info,
  DollarSign,
  AlertCircle,
} from "lucide-react";
import { Button, Badge, Card, Select, Input, Modal, Skeleton } from "@/components/ui";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { formatMoney } from "@/lib/payments/regional";
import {
  StatementUploadPreviewDTO,
  ReconciliationBatchSummaryDTO,
} from "@edclipse/contracts";

interface BankAccountOption {
  id: string;
  bankName: string;
  nickname: string | null;
  currency: string;
  isEnabled: boolean;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

export default function StatementUploadPage() {
  const router = useRouter();
  const { hasCapability, isSuperAdmin } = useAdminPermissions();
  const canVerify = isSuperAdmin || hasCapability("commerce.payments.verify");

  const [bankAccounts, setBankAccounts] = useState<BankAccountOption[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileContentText, setFileContentText] = useState<string>("");
  const [dragActive, setDragActive] = useState<boolean>(false);

  const [isLoadingAccounts, setIsLoadingAccounts] = useState<boolean>(true);
  const [isPreviewing, setIsPreviewing] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  const [previewData, setPreviewData] = useState<StatementUploadPreviewDTO | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [duplicateBatchId, setDuplicateBatchId] = useState<string | null>(null);
  const [uploadSuccessBatch, setUploadSuccessBatch] = useState<ReconciliationBatchSummaryDTO | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load active bank accounts for selection
  useEffect(() => {
    async function loadAccounts() {
      try {
        setIsLoadingAccounts(true);
        const res = await fetch("/api/admin/payments/bank-accounts");
        if (res.ok) {
          const data = await res.json();
          const accounts = (data.accounts || []).filter((a: any) => a.isEnabled !== false);
          setBankAccounts(accounts);
          if (accounts.length > 0 && !selectedAccountId) {
            setSelectedAccountId(accounts[0].id);
          }
        }
      } catch (err) {
        console.error("Failed to fetch bank accounts:", err);
      } finally {
        setIsLoadingAccounts(false);
      }
    }
    loadAccounts();
  }, [selectedAccountId]);

  if (!canVerify) {
    return (
      <div className="p-8 max-w-4xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-zinc-100">Upload Permission Required</h1>
        <p className="text-sm text-zinc-400">
          Only authorized staff with settlement verification privileges can ingest bank statements.
          Required capability: <code className="text-brand-300 font-mono">commerce.payments.verify</code>.
        </p>
        <Link href="/admin/payments/reconciliation">
          <Button variant="outline" className="mt-4">
            Return to Overview
          </Button>
        </Link>
      </div>
    );
  }

  const handleFileChange = async (file: File | null) => {
    setUploadError(null);
    setPreviewError(null);
    setDuplicateBatchId(null);
    setPreviewData(null);
    setUploadSuccessBatch(null);

    if (!file) {
      setSelectedFile(null);
      setFileContentText("");
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setUploadError(`File exceeds 5 MB limit (selected size: ${(file.size / (1024 * 1024)).toFixed(2)} MB).`);
      return;
    }

    setSelectedFile(file);
    try {
      const text = await file.text();
      setFileContentText(text);
    } catch {
      setUploadError("Could not read statement file content.");
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  // Preview statement parser results before persisting
  const handlePreview = async () => {
    if (!selectedFile || !fileContentText || !selectedAccountId) return;
    try {
      setIsPreviewing(true);
      setPreviewError(null);
      setUploadError(null);
      setDuplicateBatchId(null);

      const res = await fetch("/api/admin/payments/reconciliation/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankAccountId: selectedAccountId,
          filename: selectedFile.name,
          fileContent: fileContentText,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to preview statement.");
      }

      setPreviewData(data.preview);
    } catch (err: any) {
      setPreviewError(err.message || "Preview failed.");
    } finally {
      setIsPreviewing(false);
    }
  };

  // Ingest statement and persist batch & lines
  const handleUpload = async () => {
    if (!selectedFile || !fileContentText || !selectedAccountId || isUploading) return;
    try {
      setIsUploading(true);
      setUploadError(null);
      setDuplicateBatchId(null);

      const res = await fetch("/api/admin/payments/reconciliation/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankAccountId: selectedAccountId,
          filename: selectedFile.name,
          fileContent: fileContentText,
        }),
      });

      const data = await res.json();
      if (res.status === 409 && data.existingBatchId) {
        setDuplicateBatchId(data.existingBatchId);
        throw new Error(data.error || "This statement file was already uploaded.");
      }

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to ingest statement.");
      }

      setUploadSuccessBatch(data.batch);
      setPreviewData(null);
    } catch (err: any) {
      setUploadError(err.message || "Failed to upload statement.");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
            <Link href="/admin/payments/reconciliation" className="hover:text-zinc-200">
              Reconciliation
            </Link>
            <span>/</span>
            <span className="text-zinc-200">Upload Statement</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-3">
            <Upload className="w-6 h-6 text-brand-400" />
            Bank Statement Ingestion
          </h1>
          <p className="text-sm text-zinc-400">
            Secure CSV & MT940 statement parsing with SHA-256 duplicate defense and advisory order matching
          </p>
        </div>

        <Link href="/admin/payments/reconciliation">
          <Button variant="outline" size="sm" className="border-zinc-700 text-zinc-300">
            Cancel & Return
          </Button>
        </Link>
      </div>

      {/* Success Notification */}
      {uploadSuccessBatch && (
        <Card className="p-6 border-emerald-500/30 bg-emerald-500/10 space-y-4">
          <div className="flex items-center gap-3 text-emerald-300">
            <CheckCircle2 className="w-6 h-6 shrink-0" />
            <div>
              <h3 className="font-semibold text-base">Statement Successfully Ingested</h3>
              <p className="text-xs text-emerald-200/90 mt-0.5">
                Batch <span className="font-mono">{uploadSuccessBatch.id}</span> created with{" "}
                <span className="font-bold">{uploadSuccessBatch.totalLines}</span> transaction lines.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-emerald-500/20 text-xs">
            <div>
              <span className="text-zinc-400 block text-[11px]">Total Credits</span>
              <span className="font-mono font-bold text-emerald-300">
                {formatMoney(Number(uploadSuccessBatch.totalCreditsMinor || 0), uploadSuccessBatch.currency)}
              </span>
            </div>
            <div>
              <span className="text-zinc-400 block text-[11px]">Advisory Matches</span>
              <span className="font-mono font-bold text-blue-300">{uploadSuccessBatch.matchedCount}</span>
            </div>
            <div>
              <span className="text-zinc-400 block text-[11px]">Unmatched Lines</span>
              <span className="font-mono font-bold text-amber-300">{uploadSuccessBatch.unmatchedCount}</span>
            </div>
            <div>
              <span className="text-zinc-400 block text-[11px]">Duplicates Detected</span>
              <span className="font-mono font-bold text-zinc-300">{uploadSuccessBatch.duplicateLinesCount}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <Link href={`/admin/payments/reconciliation/batches/${uploadSuccessBatch.id}`}>
              <Button size="sm" className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium">
                Review Transactions in Batch
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </Link>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setUploadSuccessBatch(null);
                setSelectedFile(null);
                setFileContentText("");
              }}
              className="border-zinc-700 text-zinc-300"
            >
              Upload Another Statement
            </Button>
          </div>
        </Card>
      )}

      {/* Main Form */}
      <Card className="p-6 border-zinc-800 bg-zinc-900/60 space-y-6">
        {/* Step 1: Destination Account */}
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300 block">
            1. Destination Bank Account <span className="text-brand-400">*</span>
          </label>
          <p className="text-xs text-zinc-400">
            Select the platform bank account corresponding to this statement export.
          </p>

          {isLoadingAccounts ? (
            <Skeleton className="h-10 w-full bg-zinc-800" />
          ) : (
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-200 focus:outline-none focus:border-brand-500/50"
            >
              {bankAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.bankName} {acc.nickname ? `(${acc.nickname})` : ""} — {acc.currency}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Step 2: File Selector / Drag-and-Drop */}
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300 block">
            2. Statement File (.CSV, .MT940, .STA) <span className="text-brand-400">*</span>
          </label>

          <div
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
              dragActive
                ? "border-brand-500 bg-brand-500/10"
                : selectedFile
                ? "border-brand-500/50 bg-zinc-950/60"
                : "border-zinc-800 hover:border-zinc-700 bg-zinc-950/40"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,.mt940,.sta"
              onChange={(e) => handleFileChange(e.target.files ? e.target.files[0] : null)}
              className="hidden"
            />

            <div className="flex flex-col items-center justify-center space-y-3">
              <div className="p-3 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400">
                <FileText className="w-6 h-6 text-brand-400" />
              </div>
              <div>
                {selectedFile ? (
                  <div>
                    <span className="font-semibold text-sm text-zinc-200">{selectedFile.name}</span>
                    <span className="text-xs text-zinc-400 block mt-1">
                      {(selectedFile.size / 1024).toFixed(1)} KB — Click or drag to replace
                    </span>
                  </div>
                ) : (
                  <div>
                    <span className="font-medium text-sm text-zinc-300">
                      Click to choose file, or drag and drop here
                    </span>
                    <span className="text-xs text-zinc-500 block mt-1">
                      Supported formats: Bank CSV (Meezan, HBL, SCB) and SWIFT MT940 (Up to 5 MB)
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Format Guidance Card */}
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
            <Info className="w-4 h-4 text-brand-400" />
            Supported Statement Presets & Safety Invariants
          </div>
          <ul className="text-xs text-zinc-400 space-y-1 list-disc list-inside">
            <li>
              <strong className="text-zinc-300">CSV Formats:</strong> Auto-detects Meezan Bank, Habib Bank (HBL), and Standard Chartered exports.
            </li>
            <li>
              <strong className="text-zinc-300">SWIFT MT940:</strong> Standard `:20:`, `:25:`, `:28C:`, `:60F:`, `:61:`, `:86:`, `:62F:` syntax.
            </li>
            <li>
              <strong className="text-zinc-300">Fingerprint Deduplication:</strong> Identifiable transactions deduplicated across overlapping uploads.
            </li>
            <li>
              <strong className="text-zinc-300">Formula Injection Defense:</strong> All spreadsheet formulas (`=`, `+`, `-`, `@`) sanitized automatically.
            </li>
          </ul>
        </div>

        {/* Error Callout */}
        {uploadError && (
          <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-4 text-xs text-rose-300 space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 text-rose-400" />
              Upload Error: {uploadError}
            </div>
            {duplicateBatchId && (
              <div className="pt-2 border-t border-rose-500/20">
                <Link
                  href={`/admin/payments/reconciliation/batches/${duplicateBatchId}`}
                  className="text-brand-300 hover:underline font-medium inline-flex items-center gap-1"
                >
                  View Previously Uploaded Batch #{duplicateBatchId}
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Action Controls */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
          <Button
            type="button"
            variant="outline"
            disabled={!selectedFile || isPreviewing || isUploading}
            onClick={handlePreview}
            className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
          >
            <Eye className="w-4 h-4 mr-2" />
            {isPreviewing ? "Analyzing File..." : "Preview Statement"}
          </Button>

          <Button
            type="button"
            disabled={!selectedFile || isUploading}
            onClick={handleUpload}
            className="bg-brand-600 hover:bg-brand-500 text-white font-medium"
          >
            <Upload className="w-4 h-4 mr-2" />
            {isUploading ? "Ingesting Statement..." : "Confirm & Ingest"}
          </Button>
        </div>
      </Card>

      {/* Interactive Statement Preview Modal */}
      {previewData && (
        <Modal
          isOpen={!!previewData}
          onClose={() => setPreviewData(null)}
          title={`Statement Preview: ${previewData.filename}`}
          description={`Format: ${previewData.fileFormat} | Currency: ${previewData.currency} | SHA-256: ${previewData.fileChecksum.substring(0, 12)}...`}
          maxWidth="max-w-3xl"
        >
          <div className="space-y-6">
            {/* Preview Summary Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
                <span className="text-zinc-400 block text-[11px]">Total Lines</span>
                <span className="text-base font-bold font-mono text-zinc-100">{previewData.totalLines}</span>
              </div>
              <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
                <span className="text-zinc-400 block text-[11px]">Credits Inflow</span>
                <span className="text-base font-bold font-mono text-emerald-400">
                  {formatMoney(Number(previewData.totalCreditsMinor), previewData.currency)}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
                <span className="text-zinc-400 block text-[11px]">Debits Outflow</span>
                <span className="text-base font-bold font-mono text-zinc-300">
                  {formatMoney(Number(previewData.totalDebitsMinor), previewData.currency)}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
                <span className="text-zinc-400 block text-[11px]">Detected Preset</span>
                <span className="text-sm font-semibold text-brand-300">Standard</span>
              </div>
            </div>



            {/* Sample Lines Table */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                First 10 Parsed Lines Preview
              </div>
              <div className="border border-zinc-800 rounded-lg overflow-x-auto max-h-[320px]">
                <table className="w-full text-left text-xs text-zinc-300">
                  <thead className="bg-zinc-950 text-[11px] font-semibold text-zinc-400 border-b border-zinc-800 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Dir</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                      <th className="py-2.5 px-3">Tier</th>
                      <th className="py-2.5 px-3">Narrative</th>
                      <th className="py-2.5 px-3">Ref</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {previewData.previewLines.map((line: any) => (
                      <tr key={line.lineNumber} className="hover:bg-zinc-900/60">
                        <td className="py-2 px-3 font-mono text-zinc-500">{line.lineNumber}</td>
                        <td className="py-2 px-3 font-mono text-zinc-300">
                          {new Date(line.bookingDate).toLocaleDateString()}
                        </td>
                        <td className="py-2 px-3">
                          <Badge
                            variant="neutral"
                            className={
                              line.direction === "CREDIT"
                                ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10 text-[10px]"
                                : "text-zinc-400 border-zinc-700 bg-zinc-800/40 text-[10px]"
                            }
                          >
                            {line.direction}
                          </Badge>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-medium text-zinc-200">
                          {line.amountFormatted || formatMoney(Number(line.amountMinor), previewData?.currency || "PKR")}
                        </td>
                        <td className="py-2 px-3">
                          <Badge
                            variant="neutral"
                            className={
                              line.fingerprintType === "AUTHORITATIVE_TXID"
                                ? "text-purple-400 border-purple-500/20 bg-purple-500/10 text-[9px]"
                                : line.fingerprintType === "BALANCE_CONTINUITY"
                                ? "text-blue-400 border-blue-500/20 bg-blue-500/10 text-[9px]"
                                : "text-amber-400 border-amber-500/20 bg-amber-500/10 text-[9px]"
                            }
                          >
                            {line.fingerprintType.replace("_", " ")}
                          </Badge>
                        </td>
                        <td className="py-2 px-3 max-w-[200px] truncate text-zinc-400" title={line.narrative}>
                          {line.narrative}
                        </td>
                        <td className="py-2 px-3 font-mono text-brand-300 text-[11px]">
                          {line.extractedRef || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Controls */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPreviewData(null)}
                className="border-zinc-700 text-zinc-300"
              >
                Close Preview
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setPreviewData(null);
                  handleUpload();
                }}
                disabled={isUploading}
                className="bg-brand-600 hover:bg-brand-500 text-white font-medium"
              >
                <Upload className="w-4 h-4 mr-1.5" />
                Proceed with Ingestion
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
