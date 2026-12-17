import { useState } from "react";
import { CheckCircle2, Download, Film, X } from "lucide-react";
import type { AspectRatio, TimelineClip } from "../types/editor";
import {
  estimateFileSizeMB,
  generateSRTContent,
  generateScriptTXTContent,
} from "../utils/formatters";
import { audioEngine } from "../utils/audioEngine";

export type ExportFormat = "mp4" | "webm" | "srt" | "txt";
export type ExportResolution = "720p" | "1080p" | "4k";
export type ExportFps = 24 | 30 | 60;

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectTitle: string;
  aspectRatio: AspectRatio;
  totalDuration: number;
  clips: TimelineClip[];
  scriptText: string;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  onDriveExportFrame: (time: number) => void;
  onStopPlayback: () => void;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function ExportModal({
  isOpen,
  onClose,
  projectTitle,
  aspectRatio,
  totalDuration,
  clips,
  scriptText,
  canvasRef,
  onDriveExportFrame,
  onStopPlayback,
}: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>("mp4");
  const [resolution, setResolution] = useState<ExportResolution>("1080p");
  const [fps, setFps] = useState<ExportFps>(30);
  const [quality, setQuality] = useState<number>(80);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [exportNote, setExportNote] = useState<string>("");
  const [completedFile, setCompletedFile] = useState<string>("");

  if (!isOpen) return null;

  const isVideoFormat = format === "mp4" || format === "webm";
  const safeBaseName =
    projectTitle
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "editx-project";

  const estimatedSize = estimateFileSizeMB(
    totalDuration,
    format,
    resolution,
    fps,
    quality
  );

  const handleStartExport = async () => {
    setIsExporting(true);
    setProgress(0);
    setExportNote("");
    setCompletedFile("");
    onStopPlayback();

    try {
      if (format === "srt") {
        setProgress(45);
        await new Promise((r) => setTimeout(r, 220));
        const srt = generateSRTContent(clips);
        const filename = `${safeBaseName}.srt`;
        triggerDownload(new Blob([srt], { type: "text/plain;charset=utf-8" }), filename);
        setProgress(100);
        setCompletedFile(filename);
        setIsExporting(false);
        return;
      }

      if (format === "txt") {
        setProgress(45);
        await new Promise((r) => setTimeout(r, 220));
        const txt = generateScriptTXTContent(projectTitle, scriptText, clips);
        const filename = `${safeBaseName}-script.txt`;
        triggerDownload(new Blob([txt], { type: "text/plain;charset=utf-8" }), filename);
        setProgress(100);
        setCompletedFile(filename);
        setIsExporting(false);
        return;
      }

      // Video export via Canvas captureStream + MediaRecorder
      const canvas = canvasRef.current;
      if (!canvas || typeof MediaRecorder === "undefined") {
        throw new Error("Video recording is not supported in this browser.");
      }

      const canvasStream = canvas.captureStream(fps);
      const audioStream = audioEngine.getExportAudioStream();
      const tracks = [
        ...canvasStream.getVideoTracks(),
        ...(audioStream ? audioStream.getAudioTracks() : []),
      ];
      const combinedStream = new MediaStream(tracks);

      const candidateMimes =
        format === "mp4"
          ? [
              "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
              "video/mp4",
              "video/webm;codecs=vp9,opus",
              "video/webm;codecs=vp8",
              "video/webm",
            ]
          : ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8", "video/webm"];

      const chosenMime =
        candidateMimes.find((m) => MediaRecorder.isTypeSupported(m)) || "";

      const resScale = resolution === "4k" ? 2.5 : resolution === "1080p" ? 1.4 : 0.8;
      const bitsPerSecond = Math.round((2_000_000 + (quality / 100) * 10_000_000) * resScale);

      const recorder = new MediaRecorder(
        combinedStream,
        chosenMime ? { mimeType: chosenMime, videoBitsPerSecond: bitsPerSecond } : { videoBitsPerSecond: bitsPerSecond }
      );

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const renderDurationMs = Math.min(12000, Math.max(2500, totalDuration * 350));
      const startPerf = performance.now();

      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.start(150);

        const stepFrame = (now: number) => {
          const elapsed = now - startPerf;
          const pct = Math.min(1, elapsed / renderDurationMs);
          onDriveExportFrame(pct * Math.max(1, totalDuration));
          setProgress(Math.round(pct * 96));

          if (pct < 1) {
            requestAnimationFrame(stepFrame);
          } else {
            recorder.stop();
          }
        };
        requestAnimationFrame(stepFrame);
      });

      const actualExt = chosenMime.includes("mp4") ? "mp4" : "webm";
      const outMime = chosenMime || "video/webm";
      const blob = new Blob(chunks, { type: outMime });
      const filename = `${safeBaseName}.${format === "mp4" && actualExt === "mp4" ? "mp4" : format === "mp4" ? "webm" : "webm"}`;

      if (format === "mp4" && actualExt !== "mp4") {
        setExportNote(
          "Your browser's native MediaRecorder encodes WebM; downloaded as WebM with full quality."
        );
      }

      triggerDownload(blob, filename);
      setProgress(100);
      setCompletedFile(filename);
    } catch (err: unknown) {
      setExportNote(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-md bg-[#12161f] border border-white/12 rounded-xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Film className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            <h2
              id="export-modal-title"
              className="font-display text-sm font-semibold text-slate-100"
            >
              Export & Download
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            aria-label="Close export modal"
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/6 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="export-format" className="text-xs text-slate-400">
                Format
              </label>
              <select
                id="export-format"
                value={format}
                disabled={isExporting}
                onChange={(e) => setFormat(e.target.value as ExportFormat)}
                className="bg-[#181d28] border border-white/10 rounded-md px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60"
              >
                <option value="mp4">MP4 Video</option>
                <option value="webm">WebM Video</option>
                <option value="srt">.SRT Subtitles</option>
                <option value="txt">.TXT Script</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="export-res" className="text-xs text-slate-400">
                Resolution
              </label>
              <select
                id="export-res"
                value={resolution}
                disabled={isExporting || !isVideoFormat}
                onChange={(e) => setResolution(e.target.value as ExportResolution)}
                className="bg-[#181d28] border border-white/10 rounded-md px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60 disabled:opacity-40"
              >
                <option value="720p">720p HD</option>
                <option value="1080p">1080p Full HD</option>
                <option value="4k">4K Ultra HD</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="export-fps" className="text-xs text-slate-400">
                Frame Rate
              </label>
              <select
                id="export-fps"
                value={fps}
                disabled={isExporting || !isVideoFormat}
                onChange={(e) => setFps(Number(e.target.value) as ExportFps)}
                className="bg-[#181d28] border border-white/10 rounded-md px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60 disabled:opacity-40"
              >
                <option value={24}>24 fps (Cinema)</option>
                <option value={30}>30 fps (Standard)</option>
                <option value={60}>60 fps (Smooth)</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-slate-400">Aspect Ratio</span>
              <div className="bg-[#181d28] border border-white/10 rounded-md px-3 py-2 text-xs font-mono-tabular text-slate-300">
                {aspectRatio}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs">
              <label htmlFor="export-quality" className="text-slate-400">
                Quality / Bitrate
              </label>
              <span className="font-mono-tabular text-slate-200">{quality}%</span>
            </div>
            <input
              id="export-quality"
              type="range"
              min={20}
              max={100}
              step={5}
              disabled={isExporting || !isVideoFormat}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="disabled:opacity-40"
            />
          </div>

          <div className="bg-[#181d28] border border-white/8 rounded-md px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-400">Estimated file size</span>
            <span className="font-mono-tabular font-semibold text-slate-100">
              {estimatedSize}
            </span>
          </div>

          {(isExporting || progress > 0) && (
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">
                  {isExporting ? "Rendering project..." : "Export complete"}
                </span>
                <span className="font-mono-tabular text-cyan-300">{progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-[#0b0d11] overflow-hidden border border-white/8">
                <div
                  className="h-full bg-cyan-400 transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {completedFile && (
            <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-3 py-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="truncate">Downloaded {completedFile}</span>
            </div>
          )}

          {exportNote && (
            <p className="text-[11px] text-amber-300 leading-relaxed">{exportNote}</p>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#0e1118] border-t border-white/8 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            className="px-4 py-2 rounded-md text-xs font-medium text-slate-300 hover:text-white hover:bg-white/6 disabled:opacity-40 cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleStartExport}
            disabled={isExporting}
            className="px-4 py-2 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isExporting ? "Rendering..." : "Start Export"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
