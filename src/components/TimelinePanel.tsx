import { useRef, useState } from "react";
import {
  ArrowLeftRight,
  Captions,
  Copy,
  Film,
  Image as ImageIcon,
  Mic,
  Play,
  Redo2,
  Scissors,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  ClipTransition,
  TimelineClip,
  TrackType,
  TransitionType,
} from "../types/editor";
import { formatTimecode } from "../utils/formatters";

interface TimelinePanelProps {
  clips: TimelineClip[];
  selectedClipId: string | null;
  playhead: number;
  totalDuration: number;
  canUndo: boolean;
  canRedo: boolean;
  onSelectClip: (id: string | null) => void;
  onSeek: (time: number) => void;
  onMoveClip: (id: string, newStartTime: number) => void;
  onUpdateClipTransition: (clipId: string, transitionIn: ClipTransition) => void;
  onPreviewTransition: (clipStartTime: number) => void;
  onSplitAtPlayhead: () => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

const TRANSITION_OPTIONS: Array<{ id: TransitionType; label: string; short: string }> = [
  { id: "none", label: "None", short: "Cut" },
  { id: "crossfade", label: "Crossfade", short: "Fade" },
  { id: "slide-left", label: "Slide Left", short: "Slide L" },
  { id: "slide-right", label: "Slide Right", short: "Slide R" },
  { id: "zoom-in", label: "Zoom In", short: "Zoom +" },
  { id: "zoom-out", label: "Zoom Out", short: "Zoom -" },
];

const TRACKS: { id: TrackType; label: string; icon: typeof Film }[] = [
  { id: "video", label: "Video", icon: Film },
  { id: "overlay", label: "Photos / PiP", icon: ImageIcon },
  { id: "audio", label: "AI Voice / Audio", icon: Mic },
  { id: "subtitle", label: "Subtitles", icon: Captions },
];

export function TimelinePanel({
  clips,
  selectedClipId,
  playhead,
  totalDuration,
  canUndo,
  canRedo,
  onSelectClip,
  onSeek,
  onMoveClip,
  onUpdateClipTransition,
  onPreviewTransition,
  onSplitAtPlayhead,
  onDuplicateSelected,
  onDeleteSelected,
  onUndo,
  onRedo,
}: TimelinePanelProps) {
  const [pxPerSec, setPxPerSec] = useState<number>(36);
  const [openTransitionClipId, setOpenTransitionClipId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    kind: "playhead" | "clip";
    clipId?: string;
    startX: number;
    initialTime: number;
  } | null>(null);

  const timelineSeconds = Math.max(30, Math.ceil(totalDuration + 10));
  const timelineWidth = timelineSeconds * pxPerSec;

  const getTimeFromClientX = (clientX: number): number => {
    const el = scrollContainerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    return Math.max(0, x / pxPerSec);
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      kind: "playhead",
      startX: e.clientX,
      initialTime: playhead,
    };
    onSeek(getTimeFromClientX(e.clientX));
  };

  const handleClipPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    clip: TimelineClip
  ) => {
    e.stopPropagation();
    onSelectClip(clip.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      kind: "clip",
      clipId: clip.id,
      startX: e.clientX,
      initialTime: clip.startTime,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    if (drag.kind === "playhead") {
      onSeek(getTimeFromClientX(e.clientX));
    } else if (drag.kind === "clip" && drag.clipId) {
      const deltaSec = (e.clientX - drag.startX) / pxPerSec;
      const snapped = Math.max(0, Math.round((drag.initialTime + deltaSec) * 10) / 10);
      onMoveClip(drag.clipId, snapped);
    }
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
  };

  const ticks: number[] = [];
  const step = pxPerSec >= 55 ? 1 : pxPerSec >= 28 ? 2 : 5;
  for (let s = 0; s <= timelineSeconds; s += step) {
    ticks.push(s);
  }

  return (
    <section className="h-[248px] shrink-0 bg-[#0c0f16]/80 backdrop-blur-md border-t border-white/10 flex flex-col select-none">
      {/* Timeline Action Toolbar */}
      <div className="h-10 shrink-0 px-4 border-b border-white/10 flex items-center justify-between gap-4 bg-[#10141d]/80">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo"
            aria-label="Undo"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/6 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo"
            aria-label="Redo"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/6 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-white/10 mx-1.5" />

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            title="Split clip at playhead"
            className="px-2.5 py-1 rounded text-xs font-medium text-slate-200 hover:bg-white/8 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            <span>Split</span>
          </button>

          <button
            type="button"
            onClick={onDuplicateSelected}
            disabled={!selectedClipId}
            title="Duplicate selected clip"
            className="px-2.5 py-1 rounded text-xs font-medium text-slate-200 hover:bg-white/8 disabled:opacity-35 disabled:pointer-events-none flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Duplicate</span>
          </button>

          <button
            type="button"
            onClick={onDeleteSelected}
            disabled={!selectedClipId}
            title="Delete selected clip"
            className="px-2.5 py-1 rounded text-xs font-medium text-rose-300 hover:bg-rose-500/12 disabled:opacity-35 disabled:pointer-events-none flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPxPerSec((p) => Math.max(16, p - 8))}
            aria-label="Zoom out timeline"
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/6 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={16}
            max={100}
            value={pxPerSec}
            onChange={(e) => setPxPerSec(Number(e.target.value))}
            aria-label="Timeline zoom"
            className="w-24"
          />
          <button
            type="button"
            onClick={() => setPxPerSec((p) => Math.min(100, p + 8))}
            aria-label="Zoom in timeline"
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/6 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Track Headers + Scrollable Lanes */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Track Labels Column */}
        <div className="w-40 shrink-0 bg-[#0a0d13]/85 border-r border-white/10 flex flex-col">
          <div className="h-7 border-b border-white/10 px-3 flex items-center text-[11px] font-mono-tabular text-slate-400">
            TIMECODE
          </div>
          {TRACKS.map((track) => {
            const Icon = track.icon;
            return (
              <div
                key={track.id}
                className="flex-1 border-b border-white/6 px-3 flex items-center gap-2 text-xs text-slate-300"
              >
                <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="truncate font-medium">{track.label}</span>
              </div>
            );
          })}
        </div>

        {/* Scrollable Time Ruler & Track Lanes */}
        <div
          ref={scrollContainerRef}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="flex-1 overflow-x-auto overflow-y-hidden relative bg-[#07090e]/65"
        >
          <div className="h-full relative flex flex-col" style={{ width: timelineWidth }}>
            {/* Time Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="h-7 shrink-0 border-b border-white/10 relative cursor-ew-resize bg-[#0f131b]/80"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  className="absolute top-0 bottom-0 border-l border-white/12 pl-1 flex items-center text-[10px] font-mono-tabular text-slate-400 pointer-events-none"
                  style={{ left: sec * pxPerSec }}
                >
                  {formatTimecode(sec).replace(".0", "")}
                </div>
              ))}
            </div>

            {/* 4 Track Lanes */}
            {TRACKS.map((track) => {
              const trackClips = clips
                .filter((c) => c.track === track.id)
                .sort((a, b) => a.startTime - b.startTime);
              return (
                <div
                  key={track.id}
                  onClick={() => {
                    onSelectClip(null);
                    setOpenTransitionClipId(null);
                  }}
                  className="flex-1 border-b border-white/6 relative"
                >
                  {trackClips.map((clip, idx) => {
                    const isSelected = clip.id === selectedClipId;
                    const left = clip.startTime * pxPerSec;
                    const width = Math.max(24, clip.duration * pxPerSec);
                    const prevClip = idx > 0 ? trackClips[idx - 1] : null;
                    const showTransitionSeam =
                      track.id === "video" &&
                      prevClip &&
                      clip.startTime - (prevClip.startTime + prevClip.duration) <= 0.25;
                    const activeTrans = clip.transitionIn ?? { type: "none", duration: 0.8 };
                    const hasTrans = activeTrans.type !== "none";
                    const transWidth = hasTrans
                      ? Math.min(width * 0.45, Math.max(10, activeTrans.duration * pxPerSec))
                      : 0;

                    let clipBg = "bg-[#1e293b] border-cyan-400/35 text-slate-100";
                    if (clip.track === "overlay") {
                      clipBg = "bg-[#1d2b32] border-teal-400/45 text-teal-100";
                    } else if (clip.track === "audio") {
                      clipBg =
                        clip.clipKind === "voiceover"
                          ? "bg-[#172536] border-sky-400/40 text-sky-100"
                          : clip.clipKind === "music"
                            ? "bg-[#192824] border-emerald-400/40 text-emerald-100"
                            : "bg-[#262018] border-amber-400/40 text-amber-100";
                    } else if (clip.track === "subtitle") {
                      clipBg = "bg-[#251f2e] border-indigo-400/40 text-indigo-100";
                    }

                    return (
                      <div key={clip.id}>
                        <div
                          onPointerDown={(e) => handleClipPointerDown(e, clip)}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenTransitionClipId(null);
                          }}
                          style={{ left, width }}
                          className={`absolute top-1.5 bottom-1.5 rounded border px-2 flex flex-col justify-center overflow-hidden cursor-grab active:cursor-grabbing transition-shadow ${clipBg} ${
                            isSelected
                              ? "ring-2 ring-cyan-400 border-cyan-300 z-10"
                              : "hover:brightness-110"
                          }`}
                        >
                          {transWidth > 0 && (
                            <div
                              aria-hidden="true"
                              style={{ width: transWidth }}
                              className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-cyan-400/30 to-transparent pointer-events-none"
                            />
                          )}
                          <div className="text-[11px] font-medium truncate leading-tight relative">
                            {clip.track === "subtitle"
                              ? clip.subtitleText || clip.name
                              : clip.name}
                          </div>
                          <div className="text-[10px] opacity-65 font-mono-tabular truncate relative">
                            {clip.duration.toFixed(1)}s
                            {clip.speed !== 1 ? ` · ${clip.speed}x` : ""}
                            {hasTrans
                              ? ` · ${TRANSITION_OPTIONS.find((t) => t.id === activeTrans.type)?.short ?? activeTrans.type}`
                              : ""}
                          </div>
                        </div>

                        {showTransitionSeam && (
                          <div
                            style={{ left }}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-30"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onSelectClip(clip.id);
                                setOpenTransitionClipId((cur) =>
                                  cur === clip.id ? null : clip.id
                                );
                              }}
                              title={
                                hasTrans
                                  ? `Transition: ${activeTrans.type} (${activeTrans.duration}s)`
                                  : "Add transition between clips"
                              }
                              className={`h-5 px-1.5 rounded border text-[10px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                                hasTrans
                                  ? "bg-cyan-400 text-slate-950 border-cyan-300"
                                  : "bg-[#161a23] text-slate-300 border-white/20 hover:border-cyan-400 hover:text-cyan-300"
                              }`}
                            >
                              <ArrowLeftRight className="w-2.5 h-2.5" aria-hidden="true" />
                              {hasTrans && (
                                <span className="leading-none whitespace-nowrap">
                                  {TRANSITION_OPTIONS.find((t) => t.id === activeTrans.type)?.short}
                                </span>
                              )}
                            </button>

                            {openTransitionClipId === clip.id && (
                              <div className="absolute left-1/2 -translate-x-1/2 top-7 w-52 bg-[#11151d] border border-white/15 rounded-lg p-2.5 shadow-2xl flex flex-col gap-2 z-40">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-semibold text-slate-100">
                                    Cut Transition
                                  </span>
                                  {hasTrans && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onPreviewTransition(clip.startTime);
                                        setOpenTransitionClipId(null);
                                      }}
                                      className="text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer font-medium"
                                    >
                                      <Play className="w-2.5 h-2.5 fill-current" />
                                      <span>Preview</span>
                                    </button>
                                  )}
                                </div>

                                <div className="grid grid-cols-2 gap-1">
                                  {TRANSITION_OPTIONS.map((opt) => (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() =>
                                        onUpdateClipTransition(clip.id, {
                                          type: opt.id,
                                          duration: activeTrans.duration || 0.8,
                                        })
                                      }
                                      className={`py-1 px-2 rounded text-[11px] text-left cursor-pointer transition-colors ${
                                        activeTrans.type === opt.id
                                          ? "bg-cyan-400 text-slate-950 font-semibold"
                                          : "bg-[#1a1f2b] text-slate-300 hover:text-white"
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>

                                {hasTrans && (
                                  <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/10">
                                    <span className="text-[10px] text-slate-400">Duration</span>
                                    <div className="flex items-center gap-1">
                                      {[0.5, 0.8, 1.2].map((dur) => (
                                        <button
                                          key={dur}
                                          type="button"
                                          onClick={() =>
                                            onUpdateClipTransition(clip.id, {
                                              type: activeTrans.type,
                                              duration: dur,
                                            })
                                          }
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular cursor-pointer ${
                                            Math.abs((activeTrans.duration || 0.8) - dur) < 0.05
                                              ? "bg-cyan-400/20 text-cyan-300"
                                              : "text-slate-400 hover:text-slate-200"
                                          }`}
                                        >
                                          {dur}s
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Playhead Needle */}
            <div
              className="absolute top-0 bottom-0 w-px bg-amber-400 pointer-events-none z-20"
              style={{ left: playhead * pxPerSec }}
            >
              <div className="w-2.5 h-2.5 bg-amber-400 -translate-x-[4.5px] rotate-45 -translate-y-0.5 rounded-[1px]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
