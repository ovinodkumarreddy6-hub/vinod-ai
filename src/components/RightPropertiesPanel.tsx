import { useState } from "react";
import { Play, RotateCcw, Sliders, Type, Volume2, VolumeX, Gauge, Wand2 } from "lucide-react";
import type {
  ClipAnimationPreset,
  TextAnimationPreset,
  TextOverlay,
  TimelineClip,
  TransitionType,
  VideoAdjustments,
} from "../types/editor";
import { ANIMATION_PRESETS, TEXT_ANIMATIONS } from "../utils/animationMath";
import { formatTimecode } from "../utils/formatters";
import { postJson } from "../utils/safeFetch";

interface RightPropertiesPanelProps {
  adjustments: VideoAdjustments;
  onUpdateAdjustments: (next: VideoAdjustments) => void;
  onResetAdjustments: () => void;
  textOverlay: TextOverlay;
  onUpdateTextOverlay: (next: TextOverlay) => void;
  selectedClip: TimelineClip | null;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  masterVolume: number;
  masterMuted: boolean;
  onUpdateMasterVolume: (vol: number) => void;
  onToggleMasterMute: () => void;
  projectTitle: string;
  scriptContext: string;
  onApplyAIEnhance: (
    grade: { brightness: number; contrast: number; saturation: number; grayscale: number },
    hook: { title: string; color: string }
  ) => void;
  onPreviewTransition?: (clipStartTime: number) => void;
}

type InspectorTab = "adjustments" | "text" | "clip";

const COLOR_SWATCHES = ["#ffffff", "#22d3ee", "#f59e0b", "#f43f5e", "#a3e635", "#0f172a"];

export function RightPropertiesPanel({
  adjustments,
  onUpdateAdjustments,
  onResetAdjustments,
  textOverlay,
  onUpdateTextOverlay,
  selectedClip,
  onUpdateClip,
  masterVolume,
  masterMuted,
  onUpdateMasterVolume,
  onToggleMasterMute,
  projectTitle,
  scriptContext,
  onApplyAIEnhance,
  onPreviewTransition,
}: RightPropertiesPanelProps) {
  const [tab, setTab] = useState<InspectorTab>("adjustments");
  const [colorScope, setColorScope] = useState<"global" | "clip">("global");
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhanceLabel, setEnhanceLabel] = useState<string>("");
  const [enhanceError, setEnhanceError] = useState<string>("");

  const isVisualClip =
    selectedClip && (selectedClip.track === "video" || selectedClip.track === "overlay");
  const activeScope = isVisualClip ? colorScope : "global";

  const handleAIEnhance = async () => {
    setIsEnhancing(true);
    setEnhanceError("");
    try {
      const data = await postJson<{
        brightness?: number;
        contrast?: number;
        saturation?: number;
        grayscale?: number;
        hookTitle?: string;
        hookColor?: string;
        lookName?: string;
      }>(
        "/api/ai/enhance",
        {
          prompt: scriptContext || projectTitle,
          currentTitle: projectTitle,
        },
        "Could not generate AI color look."
      );
      onApplyAIEnhance(
        {
          brightness: data.brightness ?? 104,
          contrast: data.contrast ?? 112,
          saturation: data.saturation ?? 110,
          grayscale: data.grayscale ?? 0,
        },
        {
          title: data.hookTitle || projectTitle,
          color: data.hookColor || "#ffffff",
        }
      );
      setEnhanceLabel(`Applied: ${data.lookName || "AI Cinema Look"}`);
    } catch (err: unknown) {
      setEnhanceError(err instanceof Error ? err.message : "AI Enhance failed.");
    } finally {
      setIsEnhancing(false);
    }
  };

  return (
    <aside className="w-[300px] shrink-0 bg-[#0d1118]/75 backdrop-blur-md border-l border-white/10 flex flex-col h-full min-h-0">
      {/* Segmented Inspector Tabs */}
      <div className="p-2.5 border-b border-white/8 shrink-0">
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#0b0d11] rounded-md border border-white/8">
          <button
            type="button"
            onClick={() => setTab("adjustments")}
            className={`py-1.5 px-2 rounded text-[11px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              tab === "adjustments"
                ? "bg-[#1b202b] text-cyan-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Sliders className="w-3 h-3" aria-hidden="true" />
            <span>Color</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("text")}
            className={`py-1.5 px-2 rounded text-[11px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              tab === "text"
                ? "bg-[#1b202b] text-cyan-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Type className="w-3 h-3" aria-hidden="true" />
            <span>Text</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("clip")}
            className={`py-1.5 px-2 rounded text-[11px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              tab === "clip"
                ? "bg-[#1b202b] text-cyan-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Gauge className="w-3 h-3" aria-hidden="true" />
            <span>Clip</span>
          </button>
        </div>
      </div>

      {/* Panel Body */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {tab === "adjustments" && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                {activeScope === "clip" ? "Clip Adjustments" : "Video Adjustments"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (activeScope === "clip" && selectedClip) {
                    onUpdateClip(selectedClip.id, { clipAdjustments: undefined });
                  } else {
                    onResetAdjustments();
                    setEnhanceLabel("");
                  }
                }}
                className="flex items-center gap-1 text-xs text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>

            {isVisualClip && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#0b0d11] rounded-md border border-white/8">
                <button
                  type="button"
                  onClick={() => setColorScope("global")}
                  className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeScope === "global"
                      ? "bg-[#1b202b] text-cyan-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Global Video
                </button>
                <button
                  type="button"
                  onClick={() => setColorScope("clip")}
                  className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeScope === "clip"
                      ? "bg-[#1b202b] text-cyan-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  This Clip / Photo
                </button>
              </div>
            )}

            {activeScope === "global" && (
              <div className="bg-[#161a23] border border-white/8 rounded-md p-2.5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleAIEnhance}
                  disabled={isEnhancing}
                  className="w-full py-1.5 px-3 rounded bg-cyan-400/12 hover:bg-cyan-400/20 border border-cyan-400/35 text-cyan-200 font-medium text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isEnhancing ? "Analyzing Tone..." : "AI Auto-Grade & Hook"}</span>
                </button>
                {enhanceLabel && (
                  <p className="text-[11px] text-cyan-300">{enhanceLabel}</p>
                )}
                {enhanceError && (
                  <p className="text-[11px] text-rose-400">{enhanceError}</p>
                )}
              </div>
            )}

            {(
              [
                { key: "brightness", label: "Brightness", min: 0, max: 200, unit: "%", def: 100 },
                { key: "contrast", label: "Contrast", min: 0, max: 200, unit: "%", def: 100 },
                { key: "saturation", label: "Saturation", min: 0, max: 200, unit: "%", def: 100 },
                { key: "blur", label: "Blur", min: 0, max: 20, unit: "px", def: 0 },
                { key: "grayscale", label: "Grayscale", min: 0, max: 100, unit: "%", def: 0 },
                { key: "opacity", label: "Opacity", min: 0, max: 100, unit: "%", def: 100 },
              ] as const
            ).map((ctrl) => {
              const val =
                activeScope === "clip" && selectedClip
                  ? selectedClip.clipAdjustments?.[ctrl.key] ?? ctrl.def
                  : adjustments[ctrl.key];

              return (
                <div key={ctrl.key} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor={`adj-${ctrl.key}`} className="text-slate-300">
                      {ctrl.label}
                    </label>
                    <span className="font-mono-tabular text-slate-200">
                      {val}
                      {ctrl.unit}
                    </span>
                  </div>
                  <input
                    id={`adj-${ctrl.key}`}
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    value={val}
                    onChange={(e) => {
                      const nextVal = Number(e.target.value);
                      if (activeScope === "clip" && selectedClip) {
                        onUpdateClip(selectedClip.id, {
                          clipAdjustments: {
                            ...(selectedClip.clipAdjustments ?? {}),
                            [ctrl.key]: nextVal,
                          },
                        });
                      } else {
                        onUpdateAdjustments({
                          ...adjustments,
                          [ctrl.key]: nextVal,
                        });
                      }
                    }}
                  />
                </div>
              );
            })}
          </div>
        )}

        {tab === "text" && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Text Overlay
              </h2>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <span>Show</span>
                <input
                  type="checkbox"
                  checked={textOverlay.enabled}
                  onChange={(e) =>
                    onUpdateTextOverlay({ ...textOverlay, enabled: e.target.checked })
                  }
                  className="accent-cyan-400 w-3.5 h-3.5"
                />
              </label>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="overlay-text" className="text-xs text-slate-400">
                On-Screen Title
              </label>
              <input
                id="overlay-text"
                type="text"
                value={textOverlay.text}
                onChange={(e) =>
                  onUpdateTextOverlay({
                    ...textOverlay,
                    enabled: true,
                    text: e.target.value,
                  })
                }
                placeholder="Enter headline or title..."
                className="bg-[#161a23] border border-white/10 focus:border-cyan-400/60 rounded-md px-3 py-2 text-xs text-slate-100 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs">
                <label htmlFor="overlay-size" className="text-slate-400">
                  Font Size
                </label>
                <span className="font-mono-tabular text-slate-200">
                  {textOverlay.fontSize}px
                </span>
              </div>
              <input
                id="overlay-size"
                type="range"
                min={18}
                max={72}
                value={textOverlay.fontSize}
                onChange={(e) =>
                  onUpdateTextOverlay({
                    ...textOverlay,
                    fontSize: Number(e.target.value),
                  })
                }
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-slate-400">Text Color</span>
              <div className="flex items-center gap-2">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Color ${hex}`}
                    onClick={() => onUpdateTextOverlay({ ...textOverlay, color: hex })}
                    className={`w-6 h-6 rounded-full border cursor-pointer transition-transform ${
                      textOverlay.color.toLowerCase() === hex
                        ? "border-cyan-400 scale-110"
                        : "border-white/20"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <input
                  type="color"
                  value={textOverlay.color}
                  onChange={(e) =>
                    onUpdateTextOverlay({ ...textOverlay, color: e.target.value })
                  }
                  aria-label="Custom text color"
                  className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer ml-auto"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-slate-400">Position</span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#161a23] border border-white/8 rounded-md">
                {(["top", "center", "bottom"] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => onUpdateTextOverlay({ ...textOverlay, position: pos })}
                    className={`py-1.5 text-xs font-medium rounded capitalize cursor-pointer transition-colors ${
                      textOverlay.position === pos
                        ? "bg-cyan-400 text-slate-950 font-semibold"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="overlay-anim" className="text-xs text-slate-400">
                Title Animation
              </label>
              <select
                id="overlay-anim"
                value={textOverlay.animation ?? "none"}
                onChange={(e) =>
                  onUpdateTextOverlay({
                    ...textOverlay,
                    animation: e.target.value as TextAnimationPreset,
                  })
                }
                className="bg-[#161a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
              >
                {TEXT_ANIMATIONS.map((anim) => (
                  <option key={anim.id} value={anim.id}>
                    {anim.label}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center justify-between bg-[#161a23] border border-white/8 rounded-md p-2.5 cursor-pointer">
              <span className="text-xs text-slate-300">Dark Label Backdrop</span>
              <input
                type="checkbox"
                checked={textOverlay.backdrop}
                onChange={(e) =>
                  onUpdateTextOverlay({ ...textOverlay, backdrop: e.target.checked })
                }
                className="accent-cyan-400 w-3.5 h-3.5"
              />
            </label>
          </div>
        )}

        {tab === "clip" && (
          <div className="flex flex-col gap-5">
            {/* Selected Clip Section */}
            <div className="flex flex-col gap-3">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Clip Controls
              </h2>

              {!selectedClip ? (
                <div className="bg-[#161a23] border border-white/8 rounded-md p-3 text-xs text-slate-400 leading-relaxed">
                  Select any clip on the timeline to adjust playback speed, volume, or caption
                  text.
                </div>
              ) : (
                <div className="flex flex-col gap-3.5">
                  <div className="bg-[#161a23] border border-white/8 rounded-md p-2.5">
                    <div className="text-xs font-medium text-slate-100 truncate">
                      {selectedClip.name}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                      {selectedClip.track} · {formatTimecode(selectedClip.startTime)} to{" "}
                      {formatTimecode(selectedClip.startTime + selectedClip.duration)}
                    </div>
                  </div>

                  {selectedClip.track === "subtitle" && (
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="clip-sub-text" className="text-xs text-slate-400">
                        Caption Text
                      </label>
                      <textarea
                        id="clip-sub-text"
                        rows={2}
                        value={selectedClip.subtitleText ?? selectedClip.name}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, {
                            subtitleText: e.target.value,
                            name: e.target.value,
                          })
                        }
                        className="bg-[#161a23] border border-white/10 rounded-md p-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60 resize-none"
                      />
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-slate-400">Playback Speed</span>
                    <div className="grid grid-cols-4 gap-1 p-1 bg-[#161a23] border border-white/8 rounded-md">
                      {[0.5, 1, 1.5, 2].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => {
                            const ratio = selectedClip.speed / spd;
                            onUpdateClip(selectedClip.id, {
                              speed: spd,
                              duration: Math.max(0.5, Number((selectedClip.duration * ratio).toFixed(2))),
                            });
                          }}
                          className={`py-1.5 text-xs font-mono-tabular rounded cursor-pointer transition-colors ${
                            selectedClip.speed === spd
                              ? "bg-cyan-400 text-slate-950 font-semibold"
                              : "text-slate-300 hover:text-white"
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>
                  </div>

                  {selectedClip.track !== "subtitle" && (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Clip Audio</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateClip(selectedClip.id, { muted: !selectedClip.muted })
                          }
                          className="flex items-center gap-1 text-xs text-slate-300 hover:text-white cursor-pointer"
                        >
                          {selectedClip.muted ? (
                            <>
                              <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                              <span>Unmute</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                              <span>Mute</span>
                            </>
                          )}
                        </button>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedClip.muted ? 0 : selectedClip.volume}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, {
                            volume: Number(e.target.value),
                            muted: Number(e.target.value) === 0,
                          })
                        }
                      />
                    </div>
                  )}

                  {(selectedClip.track === "video" || selectedClip.track === "overlay") && (() => {
                    const defaultTf = {
                      x: 0,
                      y: 0,
                      scale: selectedClip.track === "overlay" ? 0.45 : 1,
                      rotation: 0,
                      borderRadius: selectedClip.track === "overlay" ? 12 : 0,
                      motion: (selectedClip.clipKind === "image" ? "zoom-in" : "none") as
                        | "none"
                        | "zoom-in"
                        | "zoom-out"
                        | "pan-left",
                    };
                    const tf = { ...defaultTf, ...(selectedClip.transform ?? {}) };
                    const updateTf = (patch: Partial<typeof tf>) =>
                      onUpdateClip(selectedClip.id, {
                        transform: { ...tf, ...patch },
                      });

                    return (
                      <div className="pt-3 border-t border-white/8 flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-200">
                            Photo &amp; Clip Framing
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateClip(selectedClip.id, { transform: defaultTf })
                            }
                            className="text-[11px] text-slate-400 hover:text-cyan-300 cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>

                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-400">Duration</span>
                            <span className="font-mono-tabular text-slate-200">
                              {selectedClip.duration.toFixed(1)}s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={20}
                            step={0.5}
                            value={selectedClip.duration}
                            onChange={(e) =>
                              onUpdateClip(selectedClip.id, {
                                duration: Number(e.target.value),
                              })
                            }
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-400">Scale</span>
                            <span className="font-mono-tabular text-slate-200">
                              {Math.round(tf.scale * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.2}
                            max={2.2}
                            step={0.05}
                            value={tf.scale}
                            onChange={(e) => updateTf({ scale: Number(e.target.value) })}
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-slate-400">Pos X</span>
                              <span className="font-mono-tabular text-slate-200">{tf.x}%</span>
                            </div>
                            <input
                              type="range"
                              min={-45}
                              max={45}
                              value={tf.x}
                              onChange={(e) => updateTf({ x: Number(e.target.value) })}
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-slate-400">Pos Y</span>
                              <span className="font-mono-tabular text-slate-200">{tf.y}%</span>
                            </div>
                            <input
                              type="range"
                              min={-45}
                              max={45}
                              value={tf.y}
                              onChange={(e) => updateTf({ y: Number(e.target.value) })}
                            />
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-400">Rotation</span>
                            <span className="font-mono-tabular text-slate-200">
                              {tf.rotation}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-45}
                            max={45}
                            value={tf.rotation}
                            onChange={(e) => updateTf({ rotation: Number(e.target.value) })}
                          />
                        </div>

                        {selectedClip.track === "overlay" && (
                          <div className="flex flex-col gap-1">
                            <div className="flex justify-between text-xs">
                              <span className="text-slate-400">Corner Radius</span>
                              <span className="font-mono-tabular text-slate-200">
                                {tf.borderRadius}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={48}
                              value={tf.borderRadius}
                              onChange={(e) =>
                                updateTf({ borderRadius: Number(e.target.value) })
                              }
                            />
                          </div>
                        )}

                        <div className="flex flex-col gap-1">
                          <label htmlFor="clip-motion" className="text-xs text-slate-400">
                            Camera Drift
                          </label>
                          <select
                            id="clip-motion"
                            value={tf.motion}
                            onChange={(e) =>
                              updateTf({
                                motion: e.target.value as
                                  | "none"
                                  | "zoom-in"
                                  | "zoom-out"
                                  | "pan-left",
                              })
                            }
                            className="bg-[#161a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                          >
                            <option value="zoom-in">Slow Zoom In</option>
                            <option value="zoom-out">Slow Zoom Out</option>
                            <option value="pan-left">Smooth Pan Left</option>
                            <option value="none">Static</option>
                          </select>
                        </div>

                        <div className="pt-2 border-t border-white/8 flex flex-col gap-2.5">
                          <div className="flex flex-col gap-1">
                            <label htmlFor="clip-anim-preset" className="text-xs text-slate-400">
                              Clip Animation
                            </label>
                            <select
                              id="clip-anim-preset"
                              value={selectedClip.animation?.preset ?? "none"}
                              onChange={(e) =>
                                onUpdateClip(selectedClip.id, {
                                  animation: {
                                    preset: e.target.value as ClipAnimationPreset,
                                    intensity: selectedClip.animation?.intensity ?? 65,
                                    speed: selectedClip.animation?.speed ?? 1,
                                    easing: selectedClip.animation?.easing ?? "smooth",
                                  },
                                })
                              }
                              className="bg-[#161a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                            >
                              {ANIMATION_PRESETS.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {(selectedClip.animation?.preset ?? "none") !== "none" && (
                            <div className="flex flex-col gap-1">
                              <div className="flex justify-between text-xs">
                                <span className="text-slate-400">Animation Intensity</span>
                                <span className="font-mono-tabular text-slate-200">
                                  {selectedClip.animation?.intensity ?? 65}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={15}
                                max={100}
                                value={selectedClip.animation?.intensity ?? 65}
                                onChange={(e) =>
                                  onUpdateClip(selectedClip.id, {
                                    animation: {
                                      preset: selectedClip.animation?.preset ?? "fade-in",
                                      intensity: Number(e.target.value),
                                      speed: selectedClip.animation?.speed ?? 1,
                                      easing: selectedClip.animation?.easing ?? "smooth",
                                    },
                                  })
                                }
                              />
                            </div>
                          )}
                        </div>

                        {selectedClip.track === "video" && (
                          <div className="pt-2 border-t border-white/8 flex flex-col gap-2.5">
                            <div className="flex items-center justify-between">
                              <label htmlFor="clip-transition-in" className="text-xs text-slate-400">
                                Entry Transition
                              </label>
                              {(selectedClip.transitionIn?.type ?? "none") !== "none" &&
                                onPreviewTransition && (
                                  <button
                                    type="button"
                                    onClick={() => onPreviewTransition(selectedClip.startTime)}
                                    className="text-[11px] text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer"
                                  >
                                    <Play className="w-2.5 h-2.5 fill-current" />
                                    <span>Preview</span>
                                  </button>
                                )}
                            </div>
                            <select
                              id="clip-transition-in"
                              value={selectedClip.transitionIn?.type ?? "none"}
                              onChange={(e) =>
                                onUpdateClip(selectedClip.id, {
                                  transitionIn: {
                                    type: e.target.value as TransitionType,
                                    duration: selectedClip.transitionIn?.duration ?? 0.8,
                                  },
                                })
                              }
                              className="bg-[#161a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                            >
                              <option value="none">None (Hard Cut)</option>
                              <option value="crossfade">Crossfade</option>
                              <option value="slide-left">Slide Left</option>
                              <option value="slide-right">Slide Right</option>
                              <option value="zoom-in">Zoom In</option>
                              <option value="zoom-out">Zoom Out</option>
                            </select>

                            {(selectedClip.transitionIn?.type ?? "none") !== "none" && (
                              <div className="flex flex-col gap-1">
                                <div className="flex justify-between text-xs">
                                  <span className="text-slate-400">Transition Duration</span>
                                  <span className="font-mono-tabular text-slate-200">
                                    {(selectedClip.transitionIn?.duration ?? 0.8).toFixed(1)}s
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.3}
                                  max={2.0}
                                  step={0.1}
                                  value={selectedClip.transitionIn?.duration ?? 0.8}
                                  onChange={(e) =>
                                    onUpdateClip(selectedClip.id, {
                                      transitionIn: {
                                        type: selectedClip.transitionIn?.type ?? "crossfade",
                                        duration: Number(e.target.value),
                                      },
                                    })
                                  }
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Master Output Volume */}
            <div className="pt-4 border-t border-white/8 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">Master Volume</span>
                <button
                  type="button"
                  onClick={onToggleMasterMute}
                  className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {masterMuted ? "Unmute" : "Mute All"}
                </button>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={masterMuted ? 0 : masterVolume}
                  onChange={(e) => onUpdateMasterVolume(Number(e.target.value))}
                  className="flex-1"
                />
                <span className="text-xs font-mono-tabular text-slate-300 w-9 text-right">
                  {masterMuted ? "0%" : `${Math.round(masterVolume * 100)}%`}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
