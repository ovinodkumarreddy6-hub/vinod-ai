import { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  Captions,
  Download,
  Eraser,
  FileText,
  FolderUp,
  Image as ImageIcon,
  Mic,
  Music,
  Play,
  Plus,
  Ratio,
  Scissors,
  Square,
  Upload,
  Volume2,
  Wand2,
} from "lucide-react";
import type {
  AspectRatio,
  BackgroundEffect,
  MediaItem,
  MusicPresetId,
  NoiseReductionSettings,
  ReframeMode,
  SidebarTab,
  TimelineClip,
} from "../types/editor";
import { MUSIC_PRESETS, audioEngine, speakText, stopSpeech } from "../utils/audioEngine";
import { formatTimecode } from "../utils/formatters";

interface LeftSidebarProps {
  activeTab: SidebarTab;
  onSelectTab: (tab: SidebarTab) => void;
  mediaLibrary: MediaItem[];
  onUploadFiles: (files: FileList | File[]) => void;
  onAddMediaToTimeline: (item: MediaItem) => void;
  // Voiceover
  voiceoverText: string;
  onVoiceoverTextChange: (text: string) => void;
  onAddVoiceoverToTimeline: (config: {
    text: string;
    voiceURI: string;
    voiceName: string;
    lang: string;
    pitch: number;
    rate: number;
  }) => void;
  onAddGeneratedVoiceAudio: (
    url: string,
    name: string,
    duration: number,
    syncSubtitles: boolean,
    sourceText: string
  ) => void;
  // Subtitles
  onGenerateAutoSubtitles: (sourceText: string, wordsPerCaption: number) => void;
  onApplyAICaptions: (captions: { text: string; duration: number }[]) => void;
  subtitleCount: number;
  // AI Script Writer
  scriptText: string;
  onScriptTextChange: (text: string) => void;
  onSendScriptToVoiceover: (script: string) => void;
  // Background Remover
  bgEffect: BackgroundEffect;
  onUpdateBgEffect: (next: BackgroundEffect) => void;
  // Magic Cut
  timelineClips: TimelineClip[];
  onRunMagicCut: () => { removedGaps: number; trimmedSeconds: number };
  // Auto Reframe
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  onChangeReframeMode: (mode: ReframeMode) => void;
  // Noise Reduction
  noiseReduction: NoiseReductionSettings;
  onUpdateNoiseReduction: (next: NoiseReductionSettings) => void;
  // Photos
  onAddPhotoToTimeline: (
    item: MediaItem,
    target: "video" | "overlay",
    duration: number,
    motion: "none" | "zoom-in" | "zoom-out" | "pan-left"
  ) => void;
  // AI Music & SFX
  onAddMusicPresetToTimeline: (presetId: Exclude<MusicPresetId, "none">, volume: number) => void;
  onAddSfxToTimeline: (kind: "whoosh" | "chime" | "snap") => void;
}

const RAIL_ITEMS: { id: SidebarTab; label: string; icon: typeof FolderUp }[] = [
  { id: "media", label: "Media", icon: FolderUp },
  { id: "photos", label: "Photos", icon: ImageIcon },
  { id: "voiceover", label: "Voiceover", icon: Mic },
  { id: "subtitles", label: "Subtitles", icon: Captions },
  { id: "script", label: "Script AI", icon: FileText },
  { id: "bg-remover", label: "BG Cut", icon: Eraser },
  { id: "magic-cut", label: "Magic Cut", icon: Scissors },
  { id: "reframe", label: "Reframe", icon: Ratio },
  { id: "noise-reduction", label: "Denoise", icon: AudioLines },
  { id: "music", label: "Music", icon: Music },
];

export function LeftSidebar({
  activeTab,
  onSelectTab,
  mediaLibrary,
  onUploadFiles,
  onAddMediaToTimeline,
  voiceoverText,
  onVoiceoverTextChange,
  onAddVoiceoverToTimeline,
  onAddGeneratedVoiceAudio,
  onGenerateAutoSubtitles,
  onApplyAICaptions,
  subtitleCount,
  scriptText,
  onScriptTextChange,
  onSendScriptToVoiceover,
  bgEffect,
  onUpdateBgEffect,
  timelineClips,
  onRunMagicCut,
  aspectRatio,
  reframeMode,
  onChangeAspectRatio,
  onChangeReframeMode,
  noiseReduction,
  onUpdateNoiseReduction,
  onAddPhotoToTimeline,
  onAddMusicPresetToTimeline,
  onAddSfxToTimeline,
}: LeftSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [photoDuration, setPhotoDuration] = useState<number>(4);
  const [photoMotion, setPhotoMotion] = useState<
    "none" | "zoom-in" | "zoom-out" | "pan-left"
  >("zoom-in");

  // Voiceover local state
  const [voiceEngine, setVoiceEngine] = useState<"ai" | "browser">("ai");
  const [aiVoice, setAiVoice] = useState<string>("Kore");
  const [aiLang, setAiLang] = useState<string>("en-US");
  const [aiStyle, setAiStyle] = useState<string>("Clear, natural narrator");
  const [isSynthesizingAi, setIsSynthesizingAi] = useState(false);
  const [aiVoiceError, setAiVoiceError] = useState<string>("");
  const [generatedAudio, setGeneratedAudio] = useState<{
    url: string;
    duration: number;
    voice: string;
  } | null>(null);
  const [syncSubtitlesWithVoice, setSyncSubtitlesWithVoice] = useState<boolean>(true);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedLang, setSelectedLang] = useState<string>("all");
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>("");
  const [pitch, setPitch] = useState<number>(1.0);
  const [rate, setRate] = useState<number>(1.0);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Subtitles local state
  const [wordsPerCaption, setWordsPerCaption] = useState<number>(6);
  const [subtitleStatus, setSubtitleStatus] = useState<string>("");
  const [isGeneratingSubs, setIsGeneratingSubs] = useState(false);
  const [subtitleError, setSubtitleError] = useState<string>("");

  // Script Writer local state
  const [topicPrompt, setTopicPrompt] = useState<string>(
    "A cinematic 30-second creator workflow showcase"
  );
  const [scriptTone, setScriptTone] = useState<string>("engaging");
  const [scriptDuration, setScriptDuration] = useState<number>(30);
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [scriptError, setScriptError] = useState<string>("");

  // Magic cut result
  const [magicCutStatus, setMagicCutStatus] = useState<string>("");

  // Music preview state
  const [previewingMusic, setPreviewingMusic] = useState<MusicPresetId>("none");
  const [musicVolume, setMusicVolume] = useState<number>(0.45);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (list.length > 0 && !selectedVoiceURI) {
        const english = list.find((v) => v.lang.startsWith("en")) ?? list[0];
        setSelectedVoiceURI(english.voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [selectedVoiceURI]);

  const availableLanguages = useMemo(() => {
    const set = new Set(voices.map((v) => v.lang));
    return Array.from(set).sort();
  }, [voices]);

  const filteredVoices = useMemo(() => {
    if (selectedLang === "all") return voices;
    return voices.filter((v) => v.lang === selectedLang);
  }, [voices, selectedLang]);

  const selectedVoiceObj = useMemo(
    () => voices.find((v) => v.voiceURI === selectedVoiceURI) ?? filteredVoices[0],
    [voices, selectedVoiceURI, filteredVoices]
  );

  // Detect timeline gaps on video/audio tracks for Magic Cut UI
  const detectedGaps = useMemo(() => {
    const videoClips = timelineClips
      .filter((c) => c.track === "video")
      .sort((a, b) => a.startTime - b.startTime);
    let gaps = 0;
    let totalGapSeconds = 0;
    let cursor = 0;
    for (const clip of videoClips) {
      if (clip.startTime - cursor > 0.15) {
        gaps += 1;
        totalGapSeconds += clip.startTime - cursor;
      }
      cursor = Math.max(cursor, clip.startTime + clip.duration);
    }
    return { gaps, totalGapSeconds };
  }, [timelineClips]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const handlePreviewSpeech = () => {
    if (isSpeaking) {
      stopSpeech();
      setIsSpeaking(false);
      return;
    }
    setIsSpeaking(true);
    speakText({
      text: voiceoverText,
      voiceURI: selectedVoiceObj?.voiceURI,
      lang: selectedVoiceObj?.lang,
      pitch,
      rate,
      onEnd: () => setIsSpeaking(false),
    });
  };

  const handleConvertAiVoice = async () => {
    if (!voiceoverText.trim()) return;
    setIsSynthesizingAi(true);
    setAiVoiceError("");
    try {
      const res = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: voiceoverText,
          voice: aiVoice,
          language: aiLang,
          style: aiStyle,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to convert text to voice.");
      }

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || "audio/wav" });
      const url = URL.createObjectURL(blob);

      const duration = await new Promise<number>((resolve) => {
        const probe = new Audio(url);
        probe.onloadedmetadata = () =>
          resolve(Number.isFinite(probe.duration) ? probe.duration : 4);
        probe.onerror = () => resolve(4);
      });

      setGeneratedAudio({ url, duration, voice: aiVoice });
    } catch (err: unknown) {
      setAiVoiceError(
        err instanceof Error ? err.message : "Could not convert text to voice."
      );
    } finally {
      setIsSynthesizingAi(false);
    }
  };

  const handleGenerateScript = async () => {
    if (!topicPrompt.trim()) {
      setScriptError("Enter a topic prompt first.");
      return;
    }
    setIsGeneratingScript(true);
    setScriptError("");
    try {
      const res = await fetch("/api/ai/script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: topicPrompt,
          tone: scriptTone,
          durationSeconds: scriptDuration,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate script.");
      }
      if (data.script) {
        onScriptTextChange(data.script);
      }
    } catch (err: unknown) {
      setScriptError(err instanceof Error ? err.message : "Could not generate script.");
    } finally {
      setIsGeneratingScript(false);
    }
  };

  const handleToggleMusicPreview = (presetId: Exclude<MusicPresetId, "none">) => {
    if (previewingMusic === presetId) {
      audioEngine.stopMusic();
      setPreviewingMusic("none");
    } else {
      audioEngine.startMusic(presetId, musicVolume);
      setPreviewingMusic(presetId);
    }
  };

  return (
    <aside className="w-[340px] shrink-0 bg-[#11141b] border-r border-white/8 flex h-full min-h-0">
      {/* Left Icon Rail */}
      <nav
        aria-label="AI Studio Tools"
        className="w-[68px] shrink-0 bg-[#0d1016] border-r border-white/8 flex flex-col items-center py-2 gap-1 overflow-y-auto"
      >
        {RAIL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`w-14 py-2 px-1 rounded-md flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active
                  ? "bg-cyan-400/12 text-cyan-300"
                  : "text-slate-400 hover:text-slate-200 hover:bg-white/4"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-[10px] font-medium leading-none whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Active Tool Drawer */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-y-auto p-4 gap-4">
        {activeTab === "media" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Media Library
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Import local video, audio, or image files
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  fileInputRef.current?.click();
                }
              }}
              className={`border border-dashed rounded-lg p-4 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-colors ${
                isDragging
                  ? "border-cyan-400 bg-cyan-400/8"
                  : "border-white/15 bg-[#161a23] hover:border-white/30"
              }`}
            >
              <Upload className="w-5 h-5 text-cyan-400" aria-hidden="true" />
              <span className="text-xs font-medium text-slate-200">
                Drop files or click to import
              </span>
              <span className="text-[11px] text-slate-400">
                MP4, WebM, MP3, WAV, JPG, PNG
              </span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="video/*,audio/*,image/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    onUploadFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Project Assets</span>
                <span className="font-mono-tabular">{mediaLibrary.length} items</span>
              </div>

              <div className="flex flex-col gap-2">
                {mediaLibrary.map((item) => (
                  <div
                    key={item.id}
                    className="group bg-[#161a23] border border-white/8 rounded-md p-2 flex items-center gap-2.5 hover:border-white/20 transition-colors"
                  >
                    <div className="w-14 h-9 rounded bg-[#0c0f14] overflow-hidden shrink-0 flex items-center justify-center border border-white/6">
                      {item.type === "image" ? (
                        <img
                          src={item.url}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : item.type === "video" ? (
                        <video
                          src={item.url}
                          muted
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Volume2 className="w-4 h-4 text-amber-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-slate-200 truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono-tabular">
                        {item.type} · {formatTimecode(item.duration)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddMediaToTimeline(item)}
                      title="Add to Timeline"
                      aria-label={`Add ${item.name} to timeline`}
                      className="p-1.5 rounded bg-white/6 hover:bg-cyan-400 hover:text-slate-950 text-slate-200 transition-colors cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "photos" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Photos &amp; Overlays
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Add photos into video scenes or overlay on top with custom adjustments
              </p>
            </div>

            <div
              onClick={() => photoInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  photoInputRef.current?.click();
                }
              }}
              className="border border-dashed border-white/15 bg-[#161a23] hover:border-cyan-400/60 rounded-lg p-3.5 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer transition-colors"
            >
              <ImageIcon className="w-5 h-5 text-cyan-400" aria-hidden="true" />
              <span className="text-xs font-medium text-slate-200">
                Upload Photos (JPG, PNG, WebP)
              </span>
              <input
                ref={photoInputRef}
                type="file"
                multiple
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    onUploadFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 bg-[#161a23] border border-white/8 rounded-md p-3">
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Default Photo Duration</span>
                  <span className="font-mono-tabular text-slate-200">{photoDuration}s</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={15}
                  step={0.5}
                  value={photoDuration}
                  onChange={(e) => setPhotoDuration(Number(e.target.value))}
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="photo-motion" className="text-xs text-slate-400">
                  Motion Preset
                </label>
                <select
                  id="photo-motion"
                  value={photoMotion}
                  onChange={(e) =>
                    setPhotoMotion(
                      e.target.value as "none" | "zoom-in" | "zoom-out" | "pan-left"
                    )
                  }
                  className="bg-[#0f1218] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  <option value="zoom-in">Slow Zoom In</option>
                  <option value="zoom-out">Slow Zoom Out</option>
                  <option value="pan-left">Smooth Pan Left</option>
                  <option value="none">Static Frame</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Your Photos</span>
                <span className="font-mono-tabular">
                  {mediaLibrary.filter((m) => m.type === "image").length}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {mediaLibrary
                  .filter((m) => m.type === "image")
                  .map((photo) => (
                    <div
                      key={photo.id}
                      className="bg-[#161a23] border border-white/8 rounded-md p-2 flex flex-col gap-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <img
                          src={photo.url}
                          alt={photo.name}
                          referrerPolicy="no-referrer"
                          className="w-14 h-9 rounded object-cover border border-white/8 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-slate-200 truncate">
                            {photo.name}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono-tabular">
                            {photoDuration}s · {photoMotion}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onAddPhotoToTimeline(photo, "video", photoDuration, photoMotion)
                          }
                          className="py-1.5 px-2 rounded bg-white/6 hover:bg-white/12 text-[11px] font-medium text-slate-200 cursor-pointer transition-colors"
                        >
                          + Video Scene
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onAddPhotoToTimeline(photo, "overlay", photoDuration, photoMotion)
                          }
                          className="py-1.5 px-2 rounded bg-cyan-400 hover:bg-cyan-300 text-[11px] font-semibold text-slate-950 cursor-pointer transition-colors"
                        >
                          + Photo Overlay
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "voiceover" && (
          <div className="flex flex-col gap-3.5">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Text to Voiceover
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Type or paste text and convert it into spoken audio
              </p>
            </div>

            {/* Engine Switcher */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#0b0d11] rounded-md border border-white/8">
              <button
                type="button"
                onClick={() => setVoiceEngine("ai")}
                className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  voiceEngine === "ai"
                    ? "bg-[#1b202b] text-cyan-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                AI Studio Voice
              </button>
              <button
                type="button"
                onClick={() => setVoiceEngine("browser")}
                className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  voiceEngine === "browser"
                    ? "bg-[#1b202b] text-cyan-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Browser Voice
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="vo-script" className="text-xs font-medium text-slate-300">
                Text to Convert
              </label>
              <textarea
                id="vo-script"
                rows={4}
                value={voiceoverText}
                onChange={(e) => onVoiceoverTextChange(e.target.value)}
                placeholder="Type any text here to convert it to voice..."
                className="w-full rounded-md bg-[#161a23] border border-white/10 focus:border-cyan-400/60 p-2.5 text-xs text-slate-100 leading-relaxed focus:outline-none resize-none"
              />
            </div>

            {voiceEngine === "ai" ? (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="ai-vo-voice" className="text-xs text-slate-400">
                      Voice Option
                    </label>
                    <select
                      id="ai-vo-voice"
                      value={aiVoice}
                      onChange={(e) => setAiVoice(e.target.value)}
                      className="bg-[#161a23] border border-white/10 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400/60"
                    >
                      <option value="Kore">Kore · Clear</option>
                      <option value="Puck">Puck · Bright</option>
                      <option value="Charon">Charon · Deep</option>
                      <option value="Fenrir">Fenrir · Bold</option>
                      <option value="Zephyr">Zephyr · Calm</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="ai-vo-lang" className="text-xs text-slate-400">
                      Language
                    </label>
                    <select
                      id="ai-vo-lang"
                      value={aiLang}
                      onChange={(e) => setAiLang(e.target.value)}
                      className="bg-[#161a23] border border-white/10 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400/60"
                    >
                      <option value="en-US">English (US)</option>
                      <option value="en-GB">English (UK)</option>
                      <option value="es-ES">Spanish</option>
                      <option value="fr-FR">French</option>
                      <option value="de-DE">German</option>
                      <option value="ja-JP">Japanese</option>
                      <option value="hi-IN">Hindi</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ai-vo-style" className="text-xs text-slate-400">
                    Delivery Style
                  </label>
                  <select
                    id="ai-vo-style"
                    value={aiStyle}
                    onChange={(e) => setAiStyle(e.target.value)}
                    className="bg-[#161a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400/60"
                  >
                    <option value="Clear, natural narrator">Natural Narrator</option>
                    <option value="Warm documentary storyteller">Warm Documentary</option>
                    <option value="Energetic creator voiceover">Energetic Creator</option>
                    <option value="Calm, minimalist guide">Calm &amp; Minimal</option>
                    <option value="Crisp news anchor">News Anchor</option>
                  </select>
                </div>

                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>Also sync timed subtitles</span>
                  <input
                    type="checkbox"
                    checked={syncSubtitlesWithVoice}
                    onChange={(e) => setSyncSubtitlesWithVoice(e.target.checked)}
                    className="accent-cyan-400 w-3.5 h-3.5"
                  />
                </label>

                <button
                  type="button"
                  onClick={handleConvertAiVoice}
                  disabled={!voiceoverText.trim() || isSynthesizingAi}
                  className="w-full py-2 px-4 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isSynthesizingAi ? "Converting to Voice..." : "Convert Text to Voice"}</span>
                </button>

                {aiVoiceError && (
                  <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-md p-2.5">
                    {aiVoiceError}
                  </p>
                )}

                {generatedAudio && (
                  <div className="bg-[#161a23] border border-white/10 rounded-md p-3 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-200">
                        {generatedAudio.voice} Voice Ready
                      </span>
                      <span className="font-mono-tabular text-slate-400">
                        {generatedAudio.duration.toFixed(1)}s
                      </span>
                    </div>
                    <audio
                      controls
                      src={generatedAudio.url}
                      className="w-full h-8"
                    />
                    <div className="flex items-center gap-2">
                      <a
                        href={generatedAudio.url}
                        download={`voiceover-${generatedAudio.voice.toLowerCase()}.wav`}
                        className="py-1.5 px-2.5 rounded bg-white/6 hover:bg-white/12 text-xs font-medium text-slate-200 flex items-center justify-center gap-1 transition-colors"
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                        <span>.WAV</span>
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          onAddGeneratedVoiceAudio(
                            generatedAudio.url,
                            `AI Voice (${generatedAudio.voice})`,
                            generatedAudio.duration,
                            syncSubtitlesWithVoice,
                            voiceoverText
                          )
                        }
                        className="flex-1 py-1.5 px-3 rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      >
                        <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                        <span>Add to Timeline</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="vo-lang" className="text-xs text-slate-400">
                    Language
                  </label>
                  <select
                    id="vo-lang"
                    value={selectedLang}
                    onChange={(e) => setSelectedLang(e.target.value)}
                    className="bg-[#161a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400/60"
                  >
                    <option value="all">All Languages ({voices.length})</option>
                    {availableLanguages.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="vo-voice" className="text-xs text-slate-400">
                    Voice
                  </label>
                  <select
                    id="vo-voice"
                    value={selectedVoiceObj?.voiceURI ?? ""}
                    onChange={(e) => setSelectedVoiceURI(e.target.value)}
                    className="bg-[#161a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400/60"
                  >
                    {filteredVoices.length === 0 ? (
                      <option value="">System Default Voice</option>
                    ) : (
                      filteredVoices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Pitch</span>
                    <span className="font-mono-tabular text-slate-200">{pitch.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.1}
                    value={pitch}
                    onChange={(e) => setPitch(Number(e.target.value))}
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Speed</span>
                    <span className="font-mono-tabular text-slate-200">{rate.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.1}
                    value={rate}
                    onChange={(e) => setRate(Number(e.target.value))}
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handlePreviewSpeech}
                    disabled={!voiceoverText.trim()}
                    className="flex-1 py-2 px-3 rounded-md bg-[#1a1f2b] hover:bg-[#222836] border border-white/10 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {isSpeaking ? (
                      <>
                        <Square className="w-3 h-3 text-amber-400" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Preview</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAddVoiceoverToTimeline({
                        text: voiceoverText,
                        voiceURI: selectedVoiceObj?.voiceURI ?? "",
                        voiceName: selectedVoiceObj?.name ?? "System Default",
                        lang: selectedVoiceObj?.lang ?? "en-US",
                        pitch,
                        rate,
                      })
                    }
                    disabled={!voiceoverText.trim()}
                    className="flex-1 py-2 px-3 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs disabled:opacity-40 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    Add to Timeline
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "subtitles" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Auto Subtitles
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Generate timed captions synced to your script & preview
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="sub-source" className="text-xs font-medium text-slate-300">
                Caption Source Text
              </label>
              <textarea
                id="sub-source"
                rows={4}
                value={voiceoverText}
                onChange={(e) => onVoiceoverTextChange(e.target.value)}
                placeholder="Paste narration text to split into timed subtitles..."
                className="w-full rounded-md bg-[#161a23] border border-white/10 focus:border-cyan-400/60 p-2.5 text-xs text-slate-100 leading-relaxed focus:outline-none resize-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Words per caption</span>
                <span className="font-mono-tabular text-slate-200">{wordsPerCaption} words</span>
              </div>
              <input
                type="range"
                min={3}
                max={12}
                step={1}
                value={wordsPerCaption}
                onChange={(e) => setWordsPerCaption(Number(e.target.value))}
              />
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!voiceoverText.trim()) return;
                  setIsGeneratingSubs(true);
                  setSubtitleError("");
                  setSubtitleStatus("");
                  try {
                    const res = await fetch("/api/ai/subtitles", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        text: voiceoverText,
                        maxWordsPerLine: wordsPerCaption,
                      }),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                      throw new Error(data.error || "Failed to generate AI captions.");
                    }
                    if (Array.isArray(data.captions) && data.captions.length > 0) {
                      onApplyAICaptions(data.captions);
                      setSubtitleStatus(
                        `Generated ${data.captions.length} AI-paced captions on timeline.`
                      );
                    }
                  } catch (err: unknown) {
                    setSubtitleError(
                      err instanceof Error ? err.message : "Could not generate AI captions."
                    );
                  } finally {
                    setIsGeneratingSubs(false);
                  }
                }}
                disabled={!voiceoverText.trim() || isGeneratingSubs}
                className="w-full py-2 px-4 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isGeneratingSubs ? "Pacing Captions..." : "AI Smart Captions"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onGenerateAutoSubtitles(voiceoverText, wordsPerCaption);
                  setSubtitleError("");
                  setSubtitleStatus("Subtitles synced to timeline.");
                }}
                disabled={!voiceoverText.trim() || isGeneratingSubs}
                className="w-full py-2 px-4 rounded-md bg-[#1a1f2b] hover:bg-[#222836] border border-white/10 text-xs font-medium text-slate-200 disabled:opacity-40 cursor-pointer transition-colors"
              >
                Quick Word Split
              </button>
            </div>

            {subtitleError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-md p-2.5">
                {subtitleError}
              </p>
            )}

            <div className="pt-2 border-t border-white/8 flex items-center justify-between text-xs text-slate-400">
              <span>Active caption clips</span>
              <span className="font-mono-tabular text-slate-200">{subtitleCount}</span>
            </div>
            {subtitleStatus && (
              <p className="text-xs text-cyan-300">{subtitleStatus}</p>
            )}
          </div>
        )}

        {activeTab === "script" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                AI Script Writer
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Turn a topic prompt into a narration-ready script
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="topic-input" className="text-xs font-medium text-slate-300">
                Topic Prompt
              </label>
              <textarea
                id="topic-input"
                rows={3}
                value={topicPrompt}
                onChange={(e) => setTopicPrompt(e.target.value)}
                placeholder="e.g., 5 editing habits that cut production time in half"
                className="w-full rounded-md bg-[#161a23] border border-white/10 focus:border-cyan-400/60 p-2.5 text-xs text-slate-100 focus:outline-none resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label htmlFor="script-tone" className="text-xs text-slate-400">
                  Tone
                </label>
                <select
                  id="script-tone"
                  value={scriptTone}
                  onChange={(e) => setScriptTone(e.target.value)}
                  className="bg-[#161a23] border border-white/10 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  <option value="engaging">Engaging</option>
                  <option value="documentary">Documentary</option>
                  <option value="product launch">Product Launch</option>
                  <option value="tutorial">Tutorial</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="script-dur" className="text-xs text-slate-400">
                  Target Length
                </label>
                <select
                  id="script-dur"
                  value={scriptDuration}
                  onChange={(e) => setScriptDuration(Number(e.target.value))}
                  className="bg-[#161a23] border border-white/10 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  <option value={15}>15 seconds</option>
                  <option value={30}>30 seconds</option>
                  <option value={60}>60 seconds</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateScript}
              disabled={isGeneratingScript}
              className="w-full py-2 px-4 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
            >
              <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isGeneratingScript ? "Writing Script..." : "Generate Script"}</span>
            </button>

            {scriptError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-md p-2.5">
                {scriptError}
              </p>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="generated-script" className="text-xs font-medium text-slate-300">
                Generated Script
              </label>
              <textarea
                id="generated-script"
                rows={5}
                value={scriptText}
                onChange={(e) => onScriptTextChange(e.target.value)}
                placeholder="Your generated script will appear here..."
                className="w-full rounded-md bg-[#161a23] border border-white/10 focus:border-cyan-400/60 p-2.5 text-xs text-slate-100 leading-relaxed focus:outline-none resize-none"
              />
            </div>

            <button
              type="button"
              onClick={() => onSendScriptToVoiceover(scriptText)}
              disabled={!scriptText.trim()}
              className="w-full py-2 px-4 rounded-md bg-[#1a1f2b] hover:bg-[#232938] border border-white/10 text-xs font-medium text-slate-100 disabled:opacity-40 cursor-pointer transition-colors"
            >
              Send to Voiceover
            </button>
          </div>
        )}

        {activeTab === "bg-remover" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Background Remover
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Isolate foreground subject or apply optical depth blur
              </p>
            </div>

            <label className="flex items-center justify-between bg-[#161a23] border border-white/8 rounded-md p-3 cursor-pointer">
              <span className="text-xs font-medium text-slate-200">Enable Background Effect</span>
              <input
                type="checkbox"
                checked={bgEffect.enabled}
                onChange={(e) =>
                  onUpdateBgEffect({ ...bgEffect, enabled: e.target.checked })
                }
                className="accent-cyan-400 w-4 h-4"
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-slate-400">Isolation Mode</span>
              <div className="grid grid-cols-1 gap-1.5">
                {(
                  [
                    { id: "blur", label: "Depth Blur Backdrop" },
                    { id: "cutout", label: "Transparent Cutout" },
                    { id: "studio-dark", label: "Studio Charcoal Matte" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() =>
                      onUpdateBgEffect({ ...bgEffect, enabled: true, mode: mode.id })
                    }
                    className={`text-left px-3 py-2 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                      bgEffect.mode === mode.id && bgEffect.enabled
                        ? "bg-cyan-400/12 border-cyan-400/50 text-cyan-200"
                        : "bg-[#161a23] border-white/8 text-slate-300 hover:border-white/20"
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Edge Feather / Strength</span>
                <span className="font-mono-tabular text-slate-200">{bgEffect.intensity}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={bgEffect.intensity}
                onChange={(e) =>
                  onUpdateBgEffect({ ...bgEffect, intensity: Number(e.target.value) })
                }
              />
            </div>
          </div>
        )}

        {activeTab === "magic-cut" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Magic Cut
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Automatically trim silent gaps and dead air across clips
              </p>
            </div>

            <div className="bg-[#161a23] border border-white/8 rounded-md p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Detected timeline gaps</span>
                <span className="font-mono-tabular text-slate-100">{detectedGaps.gaps}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Recoverable dead air</span>
                <span className="font-mono-tabular text-amber-300">
                  {detectedGaps.totalGapSeconds.toFixed(1)}s
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const res = onRunMagicCut();
                if (res.removedGaps === 0 && res.trimmedSeconds === 0) {
                  setMagicCutStatus("Timeline is already tightly packed with zero dead air.");
                } else {
                  setMagicCutStatus(
                    `Closed ${res.removedGaps} gap(s) and trimmed ${res.trimmedSeconds.toFixed(1)}s of dead air.`
                  );
                }
              }}
              className="w-full py-2.5 px-4 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Remove Gaps & Dead Air</span>
            </button>

            {magicCutStatus && (
              <p className="text-xs text-cyan-300 leading-relaxed">{magicCutStatus}</p>
            )}
          </div>
        )}

        {activeTab === "reframe" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Auto Reframe
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Adapt canvas aspect ratio for any distribution format
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {(
                [
                  { ratio: "16:9", title: "16:9 Widescreen", sub: "YouTube · Landscape HD" },
                  { ratio: "9:16", title: "9:16 Vertical", sub: "Reels · Shorts · TikTok" },
                  { ratio: "1:1", title: "1:1 Square", sub: "Instagram · LinkedIn Feed" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.ratio}
                  type="button"
                  onClick={() => onChangeAspectRatio(opt.ratio)}
                  className={`px-3 py-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                    aspectRatio === opt.ratio
                      ? "bg-cyan-400/12 border-cyan-400/60 text-cyan-200"
                      : "bg-[#161a23] border-white/8 text-slate-300 hover:border-white/20"
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.title}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{opt.sub}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1.5 pt-2 border-t border-white/8">
              <span className="text-xs text-slate-400">Framing Behavior</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#161a23] rounded-md border border-white/8">
                <button
                  type="button"
                  onClick={() => onChangeReframeMode("cover")}
                  className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    reframeMode === "cover"
                      ? "bg-cyan-400 text-slate-950"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  Fill Crop
                </button>
                <button
                  type="button"
                  onClick={() => onChangeReframeMode("contain-blur")}
                  className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    reframeMode === "contain-blur"
                      ? "bg-cyan-400 text-slate-950"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  Fit + Blur
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === "noise-reduction" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Noise Reduction
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Attenuate room hiss and high-frequency background noise
              </p>
            </div>

            <label className="flex items-center justify-between bg-[#161a23] border border-white/8 rounded-md p-3 cursor-pointer">
              <span className="text-xs font-medium text-slate-200">Clean Audio Filter</span>
              <input
                type="checkbox"
                checked={noiseReduction.enabled}
                onChange={(e) =>
                  onUpdateNoiseReduction({ ...noiseReduction, enabled: e.target.checked })
                }
                className="accent-cyan-400 w-4 h-4"
              />
            </label>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">De-Noise Strength</span>
                <span className="font-mono-tabular text-slate-200">
                  {noiseReduction.strength}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={noiseReduction.strength}
                onChange={(e) =>
                  onUpdateNoiseReduction({
                    ...noiseReduction,
                    strength: Number(e.target.value),
                  })
                }
              />
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Applies real-time low-pass spectral smoothing across Web Audio synthesis and
              master audio routing.
            </p>
          </div>
        )}

        {activeTab === "music" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                AI Music & SFX
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Royalty-free procedural tracks & transition stingers
              </p>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Track Volume</span>
                <span className="font-mono-tabular text-slate-200">
                  {Math.round(musicVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={musicVolume}
                onChange={(e) => setMusicVolume(Number(e.target.value))}
              />
            </div>

            <div className="flex flex-col gap-2">
              {MUSIC_PRESETS.map((preset) => {
                const isPreviewing = previewingMusic === preset.id;
                return (
                  <div
                    key={preset.id}
                    className="bg-[#161a23] border border-white/8 rounded-md p-2.5 flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-100">
                          {preset.label}
                        </div>
                        <div className="text-[11px] text-slate-400">{preset.mood}</div>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                        {preset.bpm} BPM
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleMusicPreview(preset.id)}
                        className="flex-1 py-1.5 px-2.5 rounded bg-white/6 hover:bg-white/12 text-xs font-medium text-slate-200 cursor-pointer transition-colors"
                      >
                        {isPreviewing ? "Stop Preview" : "Preview"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.stopMusic();
                          setPreviewingMusic("none");
                          onAddMusicPresetToTimeline(preset.id, musicVolume);
                        }}
                        className="flex-1 py-1.5 px-2.5 rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs cursor-pointer transition-colors"
                      >
                        Add Track
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-white/8 flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-300">Quick SFX Stingers</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(["whoosh", "chime", "snap"] as const).map((sfx) => (
                  <button
                    key={sfx}
                    type="button"
                    onClick={() => {
                      audioEngine.playSfx(sfx, musicVolume);
                      onAddSfxToTimeline(sfx);
                    }}
                    className="py-1.5 px-2 rounded bg-[#161a23] hover:bg-[#1e2430] border border-white/8 text-xs font-medium text-slate-200 capitalize cursor-pointer transition-colors"
                  >
                    + {sfx}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
