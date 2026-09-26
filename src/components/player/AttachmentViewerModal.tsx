"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  FileText,
  Download,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  ExternalLink,
  AlertCircle,
  FileCode,
  FileCheck,
} from "lucide-react";
import { AttachmentData } from "@/lib/types";
import { Modal } from "@/components/ui/Modal";

interface AttachmentViewerModalProps {
  attachment: AttachmentData | null;
  onClose: () => void;
}

export function AttachmentViewerModal({
  attachment,
  onClose,
}: AttachmentViewerModalProps) {
  const [textContent, setTextContent] = useState<string>("");
  const [isLoadingText, setIsLoadingText] = useState(false);
  const [hasCopied, setHasCopied] = useState(false);
  const [isWrapEnabled, setIsWrapEnabled] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);

  const fileType = attachment?.fileType?.toLowerCase() || "file";
  const isPdf = fileType === "pdf";
  const isText = ["txt", "log", "text", "csv"].includes(fileType);
  const isMarkdown = ["md", "markdown"].includes(fileType);
  const isCode = ["code", "js", "ts", "py", "sh", "bash", "html", "css", "json", "sql"].includes(fileType);
  const isTextual = isText || isMarkdown || isCode;
  const isLink = fileType === "link" || (!attachment?.fileUrl?.startsWith("local:") && (attachment?.fileUrl?.startsWith("http://") || attachment?.fileUrl?.startsWith("https://")));
  const isDoc = ["doc", "docx", "word", "document"].includes(fileType);

  // Load textual content for in-app reader
  useEffect(() => {
    if (!attachment || !isTextual) {
      setTextContent("");
      return;
    }

    let isSubscribed = true;
    async function loadText() {
      try {
        setIsLoadingText(true);
        const res = await fetch(`/api/attachments/${attachment!.id}?content=true`);
        if (res.ok) {
          const data = await res.json();
          if (isSubscribed) {
            setTextContent(data.content || "");
          }
        } else {
          if (isSubscribed) {
            setTextContent("Failed to load document content.");
          }
        }
      } catch (err) {
        if (isSubscribed) {
          setTextContent("Error loading file content.");
        }
      } finally {
        if (isSubscribed) {
          setIsLoadingText(false);
        }
      }
    }

    loadText();
    return () => {
      isSubscribed = false;
    };
  }, [attachment, isTextual]);

  if (!attachment) return null;

  const handleCopy = () => {
    if (!textContent) return;
    navigator.clipboard.writeText(textContent);
    setHasCopied(true);
    setTimeout(() => setHasCopied(false), 2000);
  };

  // Safe markdown renderer for study notes
  const renderMarkdown = (text: string) => {
    // Basic safe formatting (headings, code blocks, bold, lists)
    const lines = text.split("\n");
    let inCodeBlock = false;
    let codeBlockContent: string[] = [];

    const elements: React.ReactNode[] = [];

    lines.forEach((line, idx) => {
      if (line.trim().startsWith("```")) {
        if (inCodeBlock) {
          elements.push(
            <pre
              key={`code-${idx}`}
              className="bg-zinc-950 p-3 rounded-lg border border-zinc-800 font-mono text-xs text-amber-300 my-2 overflow-x-auto"
            >
              <code>{codeBlockContent.join("\n")}</code>
            </pre>
          );
          codeBlockContent = [];
          inCodeBlock = false;
        } else {
          inCodeBlock = true;
        }
        return;
      }

      if (inCodeBlock) {
        codeBlockContent.push(line);
        return;
      }

      // Headings
      if (line.startsWith("# ")) {
        elements.push(
          <h1 key={idx} className="text-xl font-bold text-zinc-100 mt-4 mb-2">
            {line.replace("# ", "")}
          </h1>
        );
      } else if (line.startsWith("## ")) {
        elements.push(
          <h2 key={idx} className="text-lg font-bold text-zinc-200 mt-3 mb-1.5">
            {line.replace("## ", "")}
          </h2>
        );
      } else if (line.startsWith("### ")) {
        elements.push(
          <h3 key={idx} className="text-sm font-semibold text-zinc-200 mt-2 mb-1">
            {line.replace("### ", "")}
          </h3>
        );
      } else if (line.trim().startsWith("- ") || line.trim().startsWith("* ")) {
        elements.push(
          <li key={idx} className="text-sm text-zinc-300 ml-4 list-disc">
            {line.trim().replace(/^[-*]\s+/, "")}
          </li>
        );
      } else if (line.trim().length === 0) {
        elements.push(<div key={idx} className="h-2" />);
      } else {
        elements.push(
          <p key={idx} className="text-sm text-zinc-300 leading-relaxed">
            {line}
          </p>
        );
      }
    });

    return <div className="space-y-1">{elements}</div>;
  };

  return (
    <Modal
      isOpen={Boolean(attachment)}
      onClose={onClose}
      title={attachment.title}
      description={`${attachment.fileType.toUpperCase()} ${
        attachment.fileSize ? `• ${attachment.fileSize}` : ""
      }`}
      maxWidth={isExpanded ? "max-w-6xl" : isPdf ? "max-w-4xl" : "max-w-3xl"}
    >
      <div className="flex flex-col h-[75vh] -mx-6 -my-6">
        {/* Viewer Toolbar */}
        <div className="px-6 py-2.5 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 uppercase font-semibold">
              {attachment.fileType}
            </span>
            <span className="hidden sm:inline text-zinc-500">•</span>
            <span className="hidden sm:inline truncate max-w-xs">{attachment.title}</span>
          </div>

          <div className="flex items-center gap-2">
            {isTextual && (
              <>
                <button
                  onClick={() => setIsWrapEnabled(!isWrapEnabled)}
                  className={`px-2.5 py-1 rounded transition-colors ${
                    isWrapEnabled ? "bg-zinc-800 text-zinc-200" : "hover:bg-zinc-800 text-zinc-400"
                  }`}
                  title="Toggle Word Wrap"
                >
                  Wrap
                </button>
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
                  title="Copy Text to Clipboard"
                >
                  {hasCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </>
            )}

            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
              title={isExpanded ? "Standard View" : "Expand View"}
            >
              {isExpanded ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            <a
              href={`/api/attachments/${attachment.id}?download=true`}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-violet-600/20 text-violet-300 hover:bg-violet-600/30 border border-violet-500/30 transition-colors"
              title="Download File"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </a>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 bg-zinc-950 overflow-hidden relative">
          {/* 1. PDF Viewer */}
          {isPdf ? (
            <iframe
              src={`/api/attachments/${attachment.id}#toolbar=1`}
              className="w-full h-full border-0 bg-zinc-900"
              title={attachment.title}
            />
          ) : isTextual ? (
            /* 2. Text / Markdown / Code Viewer */
            <div className="w-full h-full p-6 overflow-y-auto">
              {isLoadingText ? (
                <div className="flex items-center justify-center h-full text-zinc-500 font-mono text-xs">
                  Loading document text...
                </div>
              ) : isMarkdown ? (
                renderMarkdown(textContent)
              ) : (
                <pre
                  className={`font-mono text-xs sm:text-sm text-zinc-200 leading-relaxed selection:bg-violet-900/60 ${
                    isWrapEnabled ? "whitespace-pre-wrap break-words" : "whitespace-pre overflow-x-auto"
                  }`}
                >
                  <code>{textContent}</code>
                </pre>
              )}
            </div>
          ) : isLink ? (
            /* 3. External Web Link / Resource Card */
            <div className="flex flex-col items-center justify-center h-full p-8 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-violet-600/20 to-indigo-600/20 border border-violet-500/30 flex items-center justify-center text-violet-400 shadow-xl shadow-violet-600/10">
                <ExternalLink className="w-8 h-8" />
              </div>
              <div className="max-w-md space-y-2">
                <h4 className="text-base font-bold text-zinc-100">
                  {attachment.title}
                </h4>
                <p className="text-xs text-zinc-400">
                  This study material is an external resource or reference provided for this lecture.
                </p>
                <div className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-300 break-all select-all">
                  {attachment.fileUrl}
                </div>
              </div>
              <div className="flex items-center gap-3 pt-2">
                <a
                  href={attachment.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-medium text-xs shadow-lg shadow-violet-600/30 transition-transform active:scale-95"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open Resource</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(attachment.fileUrl);
                    setHasCopied(true);
                    setTimeout(() => setHasCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs border border-zinc-700 transition-colors"
                >
                  {hasCopied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span className="text-emerald-400">URL Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy URL</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : isDoc ? (
            /* 4. Word / Office Document Card */
            <div className="flex flex-col items-center justify-center h-full p-8 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400 shadow-xl shadow-blue-500/10">
                <FileText className="w-8 h-8" />
              </div>
              <div className="max-w-md space-y-2">
                <div className="flex items-center justify-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-blue-500/20 text-blue-300 border border-blue-500/30">
                    {fileType.toUpperCase()} DOCUMENT
                  </span>
                  {attachment.fileSize && (
                    <span className="text-xs text-zinc-400">• {attachment.fileSize}</span>
                  )}
                </div>
                <h4 className="text-base font-bold text-zinc-100">
                  {attachment.title}
                </h4>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Microsoft Word and Office documents can be downloaded directly to your device and opened in Microsoft Word, Google Docs, or LibreOffice.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <a
                  href={`/api/attachments/${attachment.id}?download=true`}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs shadow-lg shadow-blue-600/30 transition-transform active:scale-95"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Document</span>
                </a>
                {attachment.fileUrl && !attachment.fileUrl.startsWith("local:") && (
                  <a
                    href={`https://docs.google.com/viewer?url=${encodeURIComponent(attachment.fileUrl)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs border border-zinc-700 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>View in Google Docs</span>
                  </a>
                )}
              </div>
            </div>
          ) : (
            /* 5. Unsupported / Binary File Fallback */
            <div className="flex flex-col items-center justify-center h-full p-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500">
                <FileText className="w-7 h-7" />
              </div>
              <div className="max-w-sm space-y-1">
                <h4 className="text-base font-semibold text-zinc-200">
                  Preview Not Available
                </h4>
                <p className="text-xs text-zinc-400">
                  In-browser preview is not supported for &quot;.{fileType}&quot; files. You can download the file to inspect it on your computer.
                </p>
              </div>
              <a
                href={`/api/attachments/${attachment.id}?download=true`}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-medium text-xs shadow-lg shadow-violet-600/30 transition-transform active:scale-95"
              >
                <Download className="w-4 h-4" />
                <span>Download Attachment</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
