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
  Presentation,
  Ratio,
  Scissors,
  Sparkles,
  Square,
  Upload,
  Volume2,
  Wand2,
  X,
} from "lucide-react";
import type {
  AspectRatio,
  BackgroundEffect,
  ClipAnimation,
  ClipAnimationPreset,
  MediaItem,
  MusicPresetId,
  NoiseReductionSettings,
  ReframeMode,
  SidebarTab,
  SlideExplanation,
  TaskExplanation,
  TextAnimationPreset,
  TimelineClip,
  TransitionType,
} from "../types/editor";
import { ANIMATION_PRESETS, TEXT_ANIMATIONS } from "../utils/animationMath";
import { MUSIC_PRESETS, audioEngine, speakText, stopSpeech } from "../utils/audioEngine";
import { formatTimecode } from "../utils/formatters";
import {
  compressImageBlobToJpegBase64,
  extractLegacyPptText,
  extractPptxSlides,
} from "../utils/pptxParser";
import { postJson } from "../utils/safeFetch";
import { renderSlideCardDataUrl, renderTaskCardDataUrl } from "../utils/slideRenderer";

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
  // Slides & Tasks AI
  onBuildSlidesOnTimeline: (
    deckTitle: string,
    slides: Array<SlideExplanation & { resolvedUrl: string }>,
    syncSubtitles: boolean,
    itemLabel?: "Slide" | "Task",
    options?: {
      autoPlay?: boolean;
      transitionStyle?: TransitionType | "auto";
      pacingMode?: "short" | "standard";
    }
  ) => void;
  onAddSingleSlideToTimeline: (
    slide: SlideExplanation & { resolvedUrl: string },
    itemLabel?: "Slide" | "Task"
  ) => void;
  // AI Animation Studio
  selectedClip: TimelineClip | null;
  textOverlayText: string;
  textOverlayAnimation: TextAnimationPreset;
  onApplyClipAnimation: (clipId: string, animation: ClipAnimation) => void;
  onApplyAnimationToAllVisualClips: (animation: ClipAnimation) => void;
  onApplyAIChoreography: (
    clipAnimations: Array<{ clipId: string; animation: ClipAnimation }>,
    textAnimation: TextAnimationPreset
  ) => void;
  onChangeTextAnimation: (anim: TextAnimationPreset) => void;
  onPreviewFromStart: () => void;
  // AI Music & SFX
  onAddMusicPresetToTimeline: (presetId: Exclude<MusicPresetId, "none">, volume: number) => void;
  onAddSfxToTimeline: (kind: "whoosh" | "chime" | "snap") => void;
}

const RAIL_ITEMS: { id: SidebarTab; label: string; icon: typeof FolderUp }[] = [
  { id: "media", label: "Media", icon: FolderUp },
  { id: "photos", label: "Photos", icon: ImageIcon },
  { id: "slides", label: "Files AI", icon: Presentation },
  { id: "animate", label: "Animate", icon: Sparkles },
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
  onBuildSlidesOnTimeline,
  onAddSingleSlideToTimeline,
  selectedClip,
  textOverlayText,
  textOverlayAnimation,
  onApplyClipAnimation,
  onApplyAnimationToAllVisualClips,
  onApplyAIChoreography,
  onChangeTextAnimation,
  onPreviewFromStart,
  onAddMusicPresetToTimeline,
  onAddSfxToTimeline,
}: LeftSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const slideInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isDraggingSlides, setIsDraggingSlides] = useState(false);
  const [photoDuration, setPhotoDuration] = useState<number>(4);
  const [photoMotion, setPhotoMotion] = useState<
    "none" | "zoom-in" | "zoom-out" | "pan-left"
  >("zoom-in");

  // AI Animation Studio state
  const [animPrompt, setAnimPrompt] = useState<string>(
    "Smooth cinematic reveals with energetic zoom pops on key moments"
  );
  const [animEnergy, setAnimEnergy] = useState<"subtle" | "balanced" | "dynamic">("balanced");
  const [isAnimatingAI, setIsAnimatingAI] = useState(false);
  const [animError, setAnimError] = useState("");
  const [animPlan, setAnimPlan] = useState<{
    planName: string;
    summary: string;
    items: Array<{ clipId: string; clipName: string; preset: string; reason: string }>;
  } | null>(null);
  const [manualPreset, setManualPreset] = useState<ClipAnimationPreset>("zoom-pop");
  const [manualIntensity, setManualIntensity] = useState<number>(65);
  const [manualSpeed, setManualSpeed] = useState<number>(1.0);
  const [manualEasing, setManualEasing] = useState<ClipAnimation["easing"]>("smooth");

  // Slides & Tasks AI state
  const [fileExplainMode, setFileExplainMode] = useState<"slides" | "tasks">("slides");
  const [slideFiles, setSlideFiles] = useState<
    Array<{
      id: string;
      name: string;
      mimeType: string;
      sizeLabel: string;
      base64?: string;
      textContent?: string;
      previewUrl?: string;
      slideNumber?: number;
    }>
  >([]);
  const [slideDetailLevel, setSlideDetailLevel] = useState<"concise" | "detailed">("concise");
  const [slideTone, setSlideTone] = useState<string>("clear and educational");
  const [slideVideoPacing, setSlideVideoPacing] = useState<"short" | "standard">("short");
  const [slideTransitionStyle, setSlideTransitionStyle] = useState<TransitionType | "auto">(
    "auto"
  );
  const [taskLanguage, setTaskLanguage] = useState<string>("English");
  const [isExplainingSlides, setIsExplainingSlides] = useState(false);
  const [isBuildingSlides, setIsBuildingSlides] = useState(false);
  const [slidesError, setSlidesError] = useState("");
  const [slidesStatus, setSlidesStatus] = useState("");
  const [deckTitle, setDeckTitle] = useState("");
  const [explainedSlides, setExplainedSlides] = useState<SlideExplanation[]>([]);
  const [taskSummaryTitle, setTaskSummaryTitle] = useState("");
  const [taskOverview, setTaskOverview] = useState("");
  const [explainedTasks, setExplainedTasks] = useState<TaskExplanation[]>([]);
  const [syncSlideSubtitles, setSyncSlideSubtitles] = useState(true);
  const [speakingSlideNum, setSpeakingSlideNum] = useState<number | null>(null);
  const [speakingTaskNum, setSpeakingTaskNum] = useState<number | null>(null);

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
      const data = await postJson<{ audioBase64: string; mimeType?: string }>(
        "/api/ai/tts",
        {
          text: voiceoverText,
          voice: aiVoice,
          language: aiLang,
          style: aiStyle,
        },
        "Failed to convert text to voice."
      );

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
      const data = await postJson<{ title?: string; script?: string }>(
        "/api/ai/script",
        {
          topic: topicPrompt,
          tone: scriptTone,
          durationSeconds: scriptDuration,
        },
        "Failed to generate script."
      );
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

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const commaIdx = result.indexOf(",");
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
      reader.readAsDataURL(file);
    });

  const handleSelectSlideFiles = async (files: FileList | File[]) => {
    setSlidesError("");
    setSlidesStatus("");
    const list = Array.from(files).slice(0, 15);
    const parsed: typeof slideFiles = [];

    for (const file of list) {
      const lower = file.name.toLowerCase();
      const sizeKb = Math.max(1, Math.round(file.size / 1024));
      const sizeLabel =
        sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
      const id = `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`;

      if (file.type === "application/pdf" || lower.endsWith(".pdf")) {
        if (file.size > 18 * 1024 * 1024) {
          setSlidesError(
            `"${file.name}" is ${sizeLabel}. Please upload PDFs under 18 MB (or split into smaller sections).`
          );
          continue;
        }
        const base64 = await readFileAsBase64(file);
        parsed.push({
          id,
          name: file.name,
          mimeType: "application/pdf",
          sizeLabel,
          base64,
        });
      } else if (
        lower.endsWith(".pptx") ||
        file.type.includes("officedocument.presentationml.presentation")
      ) {
        setFileExplainMode("slides");
        try {
          const pptx = await extractPptxSlides(file);
          parsed.push({
            id,
            name: `${file.name} (${pptx.slideCount} slides)`,
            mimeType: "text/plain",
            sizeLabel,
            textContent: pptx.textContent,
          });
          for (const img of pptx.images) {
            parsed.push({
              id: `${id}-s${img.slideNumber}-${Math.random().toString(36).slice(2, 5)}`,
              name: img.name,
              mimeType: img.mimeType,
              sizeLabel: "Diagram",
              base64: img.base64,
              previewUrl: img.previewUrl,
              slideNumber: img.slideNumber,
            });
          }
          setSlidesStatus(
            `Loaded ${pptx.slideCount} slide(s) and ${pptx.images.length} embedded diagram(s) from ${file.name}. Click "Explain Slide by Slide" below.`
          );
        } catch (err: unknown) {
          setSlidesError(
            err instanceof Error ? err.message : `Could not read "${file.name}".`
          );
        }
      } else if (lower.endsWith(".ppt") || file.type === "application/vnd.ms-powerpoint") {
        setFileExplainMode("slides");
        try {
          const extracted = await extractLegacyPptText(file);
          parsed.push({
            id,
            name: file.name,
            mimeType: "text/plain",
            sizeLabel,
            textContent: extracted,
          });
        } catch (err: unknown) {
          setSlidesError(
            err instanceof Error ? err.message : `Could not read "${file.name}".`
          );
        }
      } else if (file.type.startsWith("image/")) {
        const compressed = await compressImageBlobToJpegBase64(file, 1400, 0.84);
        parsed.push({
          id,
          name: file.name,
          mimeType: compressed.mimeType,
          sizeLabel,
          base64: compressed.base64,
          previewUrl: compressed.previewUrl,
        });
      } else if (
        file.type.startsWith("text/") ||
        lower.endsWith(".txt") ||
        lower.endsWith(".md") ||
        lower.endsWith(".csv") ||
        lower.endsWith(".json")
      ) {
        const textContent = await file.text();
        parsed.push({
          id,
          name: file.name,
          mimeType: file.type || "text/plain",
          sizeLabel,
          textContent,
        });
      } else {
        setSlidesError(
          `"${file.name}" is not supported. Upload PDF, PPT/PPTX, slide images (PNG/JPG/WebP), or TXT/MD files.`
        );
      }
    }

    if (parsed.length > 0) {
      setSlideFiles((prev) => [...prev, ...parsed].slice(0, 20));
    }
  };

  const handleExplainSlides = async (autoBuildAndPlay = false) => {
    if (slideFiles.length === 0) return;
    setIsExplainingSlides(true);
    setSlidesError("");
    setSlidesStatus("");
    try {
      const data = await postJson<{
        deckTitle?: string;
        slides?: SlideExplanation[];
      }>(
        "/api/ai/explain-slides",
        {
          files: slideFiles.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            base64: f.base64,
            textContent: f.textContent,
          })),
          detailLevel: slideDetailLevel,
          tone: slideTone,
          pacing: slideVideoPacing,
        },
        "Failed to explain slides."
      );

      const imageFiles = slideFiles.filter((f) => f.previewUrl);
      const rawSlides = Array.isArray(data.slides) ? data.slides : [];
      if (rawSlides.length === 0) {
        throw new Error(
          "No slides could be extracted from the uploaded file. Please try another PDF, PPTX, or slide image."
        );
      }

      const enriched = rawSlides.map((slide, idx) => {
        const matchedByNum = imageFiles.find(
          (img) => img.slideNumber && img.slideNumber === slide.slideNumber
        );
        const fallbackImage =
          imageFiles.length === rawSlides.length
            ? imageFiles[idx]?.previewUrl
            : imageFiles.length === 1 && rawSlides.length === 1
              ? imageFiles[0]?.previewUrl
              : undefined;
        return {
          ...slide,
          imageUrl: matchedByNum?.previewUrl || fallbackImage,
        };
      });

      const resolvedTitle = String(data.deckTitle || "Slide Walkthrough");
      setDeckTitle(resolvedTitle);
      setExplainedSlides(enriched);

      if (autoBuildAndPlay) {
        setIsBuildingSlides(true);
        try {
          const resolvedSlides = await Promise.all(
            enriched.map(async (slide) => ({
              ...slide,
              resolvedUrl:
                slide.imageUrl ||
                (await renderSlideCardDataUrl(slide, resolvedTitle || "Presentation")),
            }))
          );
          onBuildSlidesOnTimeline(
            resolvedTitle,
            resolvedSlides,
            syncSlideSubtitles,
            "Slide",
            {
              autoPlay: true,
              transitionStyle: slideTransitionStyle,
              pacingMode: slideVideoPacing,
            }
          );
          setSlidesStatus(
            `Auto-playing ${resolvedSlides.length} slides with voiceover, captions & transitions.`
          );
        } finally {
          setIsBuildingSlides(false);
        }
      } else {
        setSlidesStatus(`Explained ${enriched.length} slide(s).`);
      }
    } catch (err: unknown) {
      setSlidesError(
        err instanceof Error ? err.message : "Could not explain uploaded files."
      );
    } finally {
      setIsExplainingSlides(false);
    }
  };

  const handleBuildFullSlideVideo = async () => {
    if (explainedSlides.length === 0) return;
    setIsBuildingSlides(true);
    try {
      const resolvedSlides = await Promise.all(
        explainedSlides.map(async (slide) => ({
          ...slide,
          resolvedUrl:
            slide.imageUrl ||
            (await renderSlideCardDataUrl(slide, deckTitle || "Presentation")),
        }))
      );
      onBuildSlidesOnTimeline(
        deckTitle || "Slide Presentation",
        resolvedSlides,
        syncSlideSubtitles,
        "Slide",
        {
          autoPlay: true,
          transitionStyle: slideTransitionStyle,
          pacingMode: slideVideoPacing,
        }
      );
      setSlidesStatus(
        `Playing ${resolvedSlides.length} auto-advancing slides with voiceover, captions & transitions.`
      );
    } finally {
      setIsBuildingSlides(false);
    }
  };

  const handleAddSingleSlide = async (slide: SlideExplanation) => {
    const resolvedUrl =
      slide.imageUrl ||
      (await renderSlideCardDataUrl(slide, deckTitle || "Presentation"));
    onAddSingleSlideToTimeline({ ...slide, resolvedUrl });
    setSlidesStatus(`Added Slide ${slide.slideNumber} to timeline.`);
  };

  const handleToggleSlideSpeech = (slide: SlideExplanation) => {
    if (speakingSlideNum === slide.slideNumber) {
      stopSpeech();
      setSpeakingSlideNum(null);
      return;
    }
    setSpeakingTaskNum(null);
    setSpeakingSlideNum(slide.slideNumber);
    speakText({
      text: slide.narration,
      onEnd: () => setSpeakingSlideNum(null),
    });
  };

  const handlePlayAllSlidesSequential = (startIndex = 0) => {
    if (explainedSlides.length === 0) return;
    if (speakingSlideNum !== null && startIndex === 0) {
      stopSpeech();
      setSpeakingSlideNum(null);
      return;
    }
    const slide = explainedSlides[startIndex];
    if (!slide) {
      setSpeakingSlideNum(null);
      return;
    }
    setSpeakingTaskNum(null);
    setSpeakingSlideNum(slide.slideNumber);
    speakText({
      text: `Slide ${slide.slideNumber}: ${slide.slideTitle}. ${slide.narration}`,
      onEnd: () => {
        if (startIndex + 1 < explainedSlides.length) {
          handlePlayAllSlidesSequential(startIndex + 1);
        } else {
          setSpeakingSlideNum(null);
        }
      },
    });
  };

  const handleExplainTasks = async () => {
    if (slideFiles.length === 0) return;
    setIsExplainingSlides(true);
    setSlidesError("");
    setSlidesStatus("");
    try {
      const data = await postJson<{
        summaryTitle?: string;
        overview?: string;
        tasks?: TaskExplanation[];
      }>(
        "/api/ai/explain-tasks",
        {
          files: slideFiles.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            base64: f.base64,
            textContent: f.textContent,
          })),
          detailLevel: slideDetailLevel,
          language: taskLanguage,
        },
        "Failed to explain tasks."
      );

      const rawTasks = Array.isArray(data.tasks) ? data.tasks : [];
      setTaskSummaryTitle(String(data.summaryTitle || "Task Action Plan"));
      setTaskOverview(String(data.overview || ""));
      setExplainedTasks(rawTasks);
      setSlidesStatus(`Extracted and explained ${rawTasks.length} task(s).`);
    } catch (err: unknown) {
      setSlidesError(
        err instanceof Error ? err.message : "Could not explain tasks from files."
      );
    } finally {
      setIsExplainingSlides(false);
    }
  };

  const handleBuildFullTaskVideo = async () => {
    if (explainedTasks.length === 0) return;
    setIsBuildingSlides(true);
    try {
      const title = taskSummaryTitle || "Task Action Plan";
      const resolvedTasks = await Promise.all(
        explainedTasks.map(async (task) => ({
          slideNumber: task.taskNumber,
          slideTitle: task.taskTitle,
          keyPoints: task.steps,
          narration: task.narration,
          durationSeconds: task.durationSeconds,
          resolvedUrl: await renderTaskCardDataUrl(task, title),
        }))
      );
      onBuildSlidesOnTimeline(title, resolvedTasks, syncSlideSubtitles, "Task");
      setSlidesStatus(
        `Added ${resolvedTasks.length} task cards, spoken explanations, and captions to the timeline.`
      );
    } finally {
      setIsBuildingSlides(false);
    }
  };

  const handleAddSingleTask = async (task: TaskExplanation) => {
    const title = taskSummaryTitle || "Task Action Plan";
    const resolvedUrl = await renderTaskCardDataUrl(task, title);
    onAddSingleSlideToTimeline(
      {
        slideNumber: task.taskNumber,
        slideTitle: task.taskTitle,
        keyPoints: task.steps,
        narration: task.narration,
        durationSeconds: task.durationSeconds,
        resolvedUrl,
      },
      "Task"
    );
    setSlidesStatus(`Added Task ${task.taskNumber} to timeline.`);
  };

  const handleToggleTaskSpeech = (task: TaskExplanation) => {
    if (speakingTaskNum === task.taskNumber) {
      stopSpeech();
      setSpeakingTaskNum(null);
      return;
    }
    setSpeakingSlideNum(null);
    setSpeakingTaskNum(task.taskNumber);
    speakText({
      text: task.narration,
      onEnd: () => setSpeakingTaskNum(null),
    });
  };

  const handleAIChoreograph = async () => {
    const visualClips = timelineClips.filter(
      (c) => c.track === "video" || c.track === "overlay"
    );
    if (visualClips.length === 0) {
      setAnimError("Add at least one video or photo clip to the timeline first.");
      return;
    }
    setIsAnimatingAI(true);
    setAnimError("");
    try {
      const data = await postJson<{
        planName?: string;
        summary?: string;
        textAnimation?: TextAnimationPreset;
        clipAnimations?: Array<{
          clipId: string;
          preset: ClipAnimationPreset;
          intensity: number;
          speed: number;
          easing: ClipAnimation["easing"];
          reason: string;
        }>;
      }>(
        "/api/ai/animate",
        {
          prompt: animPrompt,
          energy: animEnergy,
          textOverlayText,
          clips: visualClips.map((c) => ({
            id: c.id,
            name: c.name,
            track: c.track,
            clipKind: c.clipKind,
            duration: c.duration,
          })),
        },
        "Could not generate AI animations."
      );

      const rawAnims = Array.isArray(data.clipAnimations) ? data.clipAnimations : [];

      onApplyAIChoreography(
        rawAnims.map((item) => ({
          clipId: item.clipId,
          animation: {
            preset: item.preset,
            intensity: Math.max(15, Math.min(100, Number(item.intensity) || 65)),
            speed: Math.max(0.5, Math.min(2, Number(item.speed) || 1)),
            easing: item.easing || "smooth",
          },
        })),
        (data.textAnimation as TextAnimationPreset) || "fade-up"
      );

      setAnimPlan({
        planName: String(data.planName || "AI Motion Plan"),
        summary: String(data.summary || ""),
        items: rawAnims.map((item) => ({
          clipId: item.clipId,
          clipName:
            visualClips.find((vc) => vc.id === item.clipId)?.name ?? "Visual Clip",
          preset: item.preset,
          reason: item.reason,
        })),
      });
    } catch (err: unknown) {
      setAnimError(err instanceof Error ? err.message : "AI Animation failed.");
    } finally {
      setIsAnimatingAI(false);
    }
  };

  return (
    <aside className="w-[340px] shrink-0 bg-[#0d1118]/75 backdrop-blur-md border-r border-white/10 flex h-full min-h-0">
      {/* Left Icon Rail */}
      <nav
        aria-label="AI Studio Tools"
        className="w-[68px] shrink-0 bg-[#090c11]/80 border-r border-white/10 flex flex-col items-center py-2 gap-1 overflow-y-auto"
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

        {activeTab === "slides" && (
          <div className="flex flex-col gap-3.5">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                File Explainer AI
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Upload PDF, PPT/PPTX, slide images, or notes to explain tasks or slides
              </p>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#0b0d11] rounded-md border border-white/8">
              <button
                type="button"
                onClick={() => {
                  setFileExplainMode("slides");
                  setSlidesError("");
                  setSlidesStatus("");
                }}
                className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  fileExplainMode === "slides"
                    ? "bg-[#1b202b] text-cyan-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Slide by Slide
              </button>
              <button
                type="button"
                onClick={() => {
                  setFileExplainMode("tasks");
                  setSlidesError("");
                  setSlidesStatus("");
                }}
                className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  fileExplainMode === "tasks"
                    ? "bg-[#1b202b] text-cyan-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Explain Tasks
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingSlides(true);
              }}
              onDragLeave={() => setIsDraggingSlides(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingSlides(false);
                if (e.dataTransfer.files?.length) {
                  void handleSelectSlideFiles(e.dataTransfer.files);
                }
              }}
              onClick={() => slideInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  slideInputRef.current?.click();
                }
              }}
              className={`border border-dashed rounded-lg p-3.5 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer transition-colors ${
                isDraggingSlides
                  ? "border-cyan-400 bg-cyan-400/8"
                  : "border-white/15 bg-[#161a23] hover:border-cyan-400/60"
              }`}
            >
              <Presentation className="w-5 h-5 text-cyan-400" aria-hidden="true" />
              <span className="text-xs font-medium text-slate-200">
                Drop file or click to upload
              </span>
              <span className="text-[11px] text-slate-400">
                PDF · PPT / PPTX · PNG / JPG · TXT / MD
              </span>
              <input
                ref={slideInputRef}
                type="file"
                multiple
                accept=".pdf,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,.json,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/*,text/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleSelectSlideFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
            </div>

            {slideFiles.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Uploaded Files</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSlideFiles([]);
                      setExplainedSlides([]);
                      setDeckTitle("");
                      setExplainedTasks([]);
                      setTaskSummaryTitle("");
                      setTaskOverview("");
                      setSlidesStatus("");
                    }}
                    className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>
                {slideFiles.map((f) => (
                  <div
                    key={f.id}
                    className="bg-[#161a23] border border-white/8 rounded-md px-2.5 py-1.5 flex items-center gap-2"
                  >
                    {f.previewUrl ? (
                      <img
                        src={f.previewUrl}
                        alt={f.name}
                        className="w-8 h-6 rounded object-cover border border-white/8 shrink-0"
                      />
                    ) : (
                      <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-200 truncate">{f.name}</p>
                      <p className="text-[10px] text-slate-400 font-mono-tabular">{f.sizeLabel}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      onClick={() =>
                        setSlideFiles((prev) => prev.filter((item) => item.id !== f.id))
                      }
                      className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="slide-depth" className="text-xs text-slate-400">
                  Detail
                </label>
                <select
                  id="slide-depth"
                  value={slideDetailLevel}
                  onChange={(e) =>
                    setSlideDetailLevel(e.target.value as "concise" | "detailed")
                  }
                  className="bg-[#161a23] border border-white/10 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  <option value="concise">Concise</option>
                  <option value="detailed">Detailed</option>
                </select>
              </div>
              {fileExplainMode === "tasks" ? (
                <div className="flex flex-col gap-1">
                  <label htmlFor="task-lang" className="text-xs text-slate-400">
                    Explain In
                  </label>
                  <select
                    id="task-lang"
                    value={taskLanguage}
                    onChange={(e) => setTaskLanguage(e.target.value)}
                    className="bg-[#161a23] border border-white/10 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="English">English</option>
                    <option value="Hindi">Hindi</option>
                    <option value="Telugu">Telugu</option>
                    <option value="Spanish">Spanish</option>
                    <option value="French">French</option>
                    <option value="German">German</option>
                    <option value="Japanese">Japanese</option>
                  </select>
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  <label htmlFor="slide-tone" className="text-xs text-slate-400">
                    Style
                  </label>
                  <select
                    id="slide-tone"
                    value={slideTone}
                    onChange={(e) => setSlideTone(e.target.value)}
                    className="bg-[#161a23] border border-white/10 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="clear and educational">Educational</option>
                    <option value="executive pitch">Executive Pitch</option>
                    <option value="engaging creator walkthrough">Creator Walkthrough</option>
                  </select>
                </div>
              )}
            </div>

            {fileExplainMode === "slides" && (
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor="slide-pacing" className="text-xs text-slate-400">
                    Video Pacing
                  </label>
                  <select
                    id="slide-pacing"
                    value={slideVideoPacing}
                    onChange={(e) =>
                      setSlideVideoPacing(e.target.value as "short" | "standard")
                    }
                    className="bg-[#161a23] border border-white/10 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="short">Short Video (Fast)</option>
                    <option value="standard">Standard Explainer</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="slide-transition" className="text-xs text-slate-400">
                    Slide Switch
                  </label>
                  <select
                    id="slide-transition"
                    value={slideTransitionStyle}
                    onChange={(e) =>
                      setSlideTransitionStyle(e.target.value as TransitionType | "auto")
                    }
                    className="bg-[#161a23] border border-white/10 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="auto">Auto Mix</option>
                    <option value="crossfade">Crossfade</option>
                    <option value="slide-left">Slide Left</option>
                    <option value="zoom-in">Zoom In</option>
                    <option value="none">Direct Cut</option>
                  </select>
                </div>
              </div>
            )}

            {fileExplainMode === "slides" ? (
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleExplainSlides(true)}
                  disabled={slideFiles.length === 0 || isExplainingSlides || isBuildingSlides}
                  className="w-full py-2 px-4 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>
                    {isExplainingSlides || isBuildingSlides
                      ? "Creating Auto Slide Video..."
                      : "Auto Explain & Play Short Video"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExplainSlides(false)}
                  disabled={slideFiles.length === 0 || isExplainingSlides || isBuildingSlides}
                  className="w-full py-1.5 px-3 rounded-md bg-[#1a1f2b] hover:bg-[#232938] border border-white/10 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  <span>
                    {isExplainingSlides ? "Analyzing Slides..." : "Explain Slide by Slide"}
                  </span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleExplainTasks()}
                disabled={slideFiles.length === 0 || isExplainingSlides}
                className="w-full py-2 px-4 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isExplainingSlides ? "Extracting Tasks..." : "Explain Tasks from File"}
                </span>
              </button>
            )}

            {slidesError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-md p-2.5">
                {slidesError}
              </p>
            )}

            {slidesStatus && (
              <p className="text-xs text-cyan-300">{slidesStatus}</p>
            )}

            {fileExplainMode === "tasks" && explainedTasks.length > 0 && (
              <div className="flex flex-col gap-3 pt-2 border-t border-white/8">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    {taskSummaryTitle}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                    {explainedTasks.length} tasks
                  </span>
                </div>

                {taskOverview && (
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {taskOverview}
                  </p>
                )}

                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>Include timed subtitles</span>
                  <input
                    type="checkbox"
                    checked={syncSlideSubtitles}
                    onChange={(e) => setSyncSlideSubtitles(e.target.checked)}
                    className="accent-cyan-400 w-3.5 h-3.5"
                  />
                </label>

                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleBuildFullTaskVideo()}
                    disabled={isBuildingSlides}
                    className="w-full py-2 px-3 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
                  >
                    <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                    <span>
                      {isBuildingSlides
                        ? "Building Task Video..."
                        : "Build Task Walkthrough Video"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const combined = explainedTasks
                        .map((t) => t.narration.trim())
                        .filter(Boolean)
                        .join(" ");
                      onSendScriptToVoiceover(combined);
                    }}
                    className="w-full py-1.5 px-3 rounded-md bg-[#1a1f2b] hover:bg-[#232938] border border-white/10 text-xs font-medium text-slate-200 cursor-pointer transition-colors"
                  >
                    Send All Tasks to AI Voiceover
                  </button>
                </div>

                <div className="flex flex-col gap-2.5">
                  {explainedTasks.map((task) => {
                    const isSpeakingThis = speakingTaskNum === task.taskNumber;
                    const priorityTone =
                      task.priority === "High"
                        ? "text-rose-400"
                        : task.priority === "Medium"
                          ? "text-amber-300"
                          : "text-cyan-400";
                    return (
                      <div
                        key={task.taskNumber}
                        className="bg-[#161a23] border border-white/8 rounded-md p-2.5 flex flex-col gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-mono-tabular text-slate-400">
                            <span className={priorityTone}>
                              Task {task.taskNumber} · {task.priority}
                            </span>{" "}
                            · {task.estimatedEffort}
                          </p>
                          <h3 className="text-xs font-semibold text-slate-100 leading-snug mt-0.5">
                            {task.taskTitle}
                          </h3>
                        </div>

                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {task.explanation}
                        </p>

                        {task.steps.length > 0 && (
                          <ol className="flex flex-col gap-0.5 pl-3.5 list-decimal text-[11px] text-slate-400">
                            {task.steps.slice(0, 4).map((step, i) => (
                              <li key={i}>{step}</li>
                            ))}
                          </ol>
                        )}

                        <textarea
                          rows={2}
                          value={task.narration}
                          onChange={(e) => {
                            const val = e.target.value;
                            setExplainedTasks((prev) =>
                              prev.map((item) =>
                                item.taskNumber === task.taskNumber
                                  ? { ...item, narration: val }
                                  : item
                              )
                            );
                          }}
                          className="w-full rounded bg-[#0f1218] border border-white/10 focus:border-cyan-400/60 p-2 text-[11px] text-slate-200 leading-relaxed focus:outline-none resize-none"
                        />

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleTaskSpeech(task)}
                            className="py-1.5 px-2 rounded bg-white/6 hover:bg-white/12 text-[11px] font-medium text-slate-200 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            {isSpeakingThis ? (
                              <>
                                <Square className="w-2.5 h-2.5 text-amber-400" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3 h-3 text-cyan-400" />
                                <span>Explain Aloud</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAddSingleTask(task)}
                            className="py-1.5 px-2 rounded bg-white/10 hover:bg-cyan-400 hover:text-slate-950 text-[11px] font-medium text-slate-100 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add Task</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {fileExplainMode === "slides" && explainedSlides.length > 0 && (
              <div className="flex flex-col gap-3 pt-2 border-t border-white/8">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    {deckTitle}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                    {explainedSlides.length} slides
                  </span>
                </div>

                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>Include timed subtitles</span>
                  <input
                    type="checkbox"
                    checked={syncSlideSubtitles}
                    onChange={(e) => setSyncSlideSubtitles(e.target.checked)}
                    className="accent-cyan-400 w-3.5 h-3.5"
                  />
                </label>

                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleBuildFullSlideVideo()}
                    disabled={isBuildingSlides}
                    className="w-full py-2 px-3 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
                  >
                    <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                    <span>
                      {isBuildingSlides
                        ? "Building Slide Video..."
                        : "Build Full Slide Video"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePlayAllSlidesSequential(0)}
                    className="w-full py-1.5 px-3 rounded-md bg-[#1a1f2b] hover:bg-[#232938] border border-white/10 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {speakingSlideNum !== null ? (
                      <>
                        <Square className="w-3 h-3 text-amber-400" />
                        <span>Stop Slide Playback (Slide {speakingSlideNum})</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Listen to All Slides Sequentially</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const combined = explainedSlides
                        .map((s) => s.narration.trim())
                        .filter(Boolean)
                        .join(" ");
                      onSendScriptToVoiceover(combined);
                    }}
                    className="w-full py-1.5 px-3 rounded-md bg-[#1a1f2b] hover:bg-[#232938] border border-white/10 text-xs font-medium text-slate-200 cursor-pointer transition-colors"
                  >
                    Send All Narration to AI Voiceover
                  </button>
                </div>

                <div className="flex flex-col gap-2.5">
                  {explainedSlides.map((slide) => {
                    const isSpeakingThis = speakingSlideNum === slide.slideNumber;
                    const hasDiagramText =
                      Boolean(slide.diagramExplanation?.trim()) &&
                      !/^no diagram/i.test(slide.diagramExplanation!.trim()) &&
                      !/^none\.?$/i.test(slide.diagramExplanation!.trim());
                    return (
                      <div
                        key={slide.slideNumber}
                        className="bg-[#161a23] border border-white/8 rounded-md p-2.5 flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-mono-tabular text-cyan-400">
                              Slide {slide.slideNumber} · {slide.durationSeconds}s
                            </p>
                            <h3 className="text-xs font-semibold text-slate-100 leading-snug">
                              {slide.slideTitle}
                            </h3>
                          </div>
                        </div>

                        {slide.explanation && (
                          <p className="text-[11px] text-slate-300 leading-relaxed">
                            {slide.explanation}
                          </p>
                        )}

                        {hasDiagramText && (
                          <div className="rounded bg-cyan-400/6 border border-cyan-400/20 px-2 py-1.5">
                            <p className="text-[10px] font-semibold text-cyan-300 uppercase tracking-wide">
                              Diagram / Visual Breakdown
                            </p>
                            <p className="text-[11px] text-slate-300 leading-relaxed mt-0.5">
                              {slide.diagramExplanation}
                            </p>
                          </div>
                        )}

                        {slide.keyPoints.length > 0 && (
                          <ul className="flex flex-col gap-0.5 pl-3 list-disc text-[11px] text-slate-400">
                            {slide.keyPoints.slice(0, 4).map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ul>
                        )}

                        <div className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-400">
                            Narration Script
                          </span>
                          <textarea
                            rows={3}
                            value={slide.narration}
                            onChange={(e) => {
                              const val = e.target.value;
                              setExplainedSlides((prev) =>
                                prev.map((item) =>
                                  item.slideNumber === slide.slideNumber
                                    ? { ...item, narration: val }
                                    : item
                                )
                              );
                            }}
                            className="w-full rounded bg-[#0f1218] border border-white/10 focus:border-cyan-400/60 p-2 text-[11px] text-slate-200 leading-relaxed focus:outline-none resize-none"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleSlideSpeech(slide)}
                            className="py-1.5 px-2 rounded bg-white/6 hover:bg-white/12 text-[11px] font-medium text-slate-200 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            {isSpeakingThis ? (
                              <>
                                <Square className="w-2.5 h-2.5 text-amber-400" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3 h-3 text-cyan-400" />
                                <span>Explain Aloud</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAddSingleSlide(slide)}
                            className="py-1.5 px-2 rounded bg-white/10 hover:bg-cyan-400 hover:text-slate-950 text-[11px] font-medium text-slate-100 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add Slide</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "animate" && (
          <div className="flex flex-col gap-3.5">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                AI Animation Studio
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Auto-choreograph clip entrances, kinetic camera motion, and title animations
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="anim-prompt" className="text-xs font-medium text-slate-300">
                Animation Style Prompt
              </label>
              <textarea
                id="anim-prompt"
                rows={2}
                value={animPrompt}
                onChange={(e) => setAnimPrompt(e.target.value)}
                placeholder="Describe the motion feel (e.g., snappy product launch with zoom pops)..."
                className="w-full rounded-md bg-[#161a23] border border-white/10 focus:border-cyan-400/60 p-2.5 text-xs text-slate-100 leading-relaxed focus:outline-none resize-none"
              />
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { label: "Product Launch", text: "Punchy product launch with zoom pops and crisp slide entrances" },
                  { label: "Smooth Doc", text: "Calm documentary flow with Ken Burns drift and soft fades" },
                  { label: "Slide Reveal", text: "Clean presentation reveal with smooth upward slides" },
                  { label: "High-Energy", text: "Fast Reels pacing with bounce-in, flash cuts, and pulse beats" },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setAnimPrompt(chip.text)}
                    className="py-1 px-2 rounded bg-[#161a23] hover:bg-[#1e2430] border border-white/8 text-[11px] text-slate-300 text-left truncate cursor-pointer transition-colors"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-400">Motion Energy</span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#0b0d11] rounded-md border border-white/8">
                {(["subtle", "balanced", "dynamic"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setAnimEnergy(lvl)}
                    className={`py-1.5 text-[11px] font-medium capitalize rounded transition-colors cursor-pointer ${
                      animEnergy === lvl
                        ? "bg-[#1b202b] text-cyan-300"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleAIChoreograph()}
              disabled={isAnimatingAI}
              className="w-full py-2 px-4 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isAnimatingAI ? "Choreographing Motion..." : "AI Animate Timeline"}
              </span>
            </button>

            {animError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-md p-2.5">
                {animError}
              </p>
            )}

            {animPlan && (
              <div className="bg-[#161a23] border border-white/8 rounded-md p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-cyan-300 truncate">
                    {animPlan.planName}
                  </span>
                  <button
                    type="button"
                    onClick={onPreviewFromStart}
                    className="py-1 px-2 rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" />
                    <span>Preview</span>
                  </button>
                </div>
                {animPlan.summary && (
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {animPlan.summary}
                  </p>
                )}
                <div className="flex flex-col gap-1.5 pt-1 border-t border-white/8">
                  {animPlan.items.map((item) => (
                    <div key={item.clipId} className="text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-200 font-medium truncate">
                          {item.clipName}
                        </span>
                        <span className="font-mono-tabular text-cyan-400 shrink-0">
                          {item.preset}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400">{item.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-white/8 flex flex-col gap-3">
              <span className="text-xs font-semibold text-slate-200">
                Manual Clip Animation
              </span>

              <div className="flex flex-col gap-1">
                <label htmlFor="manual-anim-preset" className="text-xs text-slate-400">
                  Effect Preset
                </label>
                <select
                  id="manual-anim-preset"
                  value={manualPreset}
                  onChange={(e) => setManualPreset(e.target.value as ClipAnimationPreset)}
                  className="bg-[#161a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  {ANIMATION_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} · {p.description}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-400">Intensity</span>
                    <span className="font-mono-tabular text-slate-200">{manualIntensity}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={100}
                    value={manualIntensity}
                    onChange={(e) => setManualIntensity(Number(e.target.value))}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-400">Speed</span>
                    <span className="font-mono-tabular text-slate-200">
                      {manualSpeed.toFixed(1)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2}
                    step={0.1}
                    value={manualSpeed}
                    onChange={(e) => setManualSpeed(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="manual-anim-easing" className="text-xs text-slate-400">
                  Easing Curve
                </label>
                <select
                  id="manual-anim-easing"
                  value={manualEasing}
                  onChange={(e) =>
                    setManualEasing(e.target.value as ClipAnimation["easing"])
                  }
                  className="bg-[#161a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  <option value="smooth">Smooth Ease Out</option>
                  <option value="snappy">Snappy Quart</option>
                  <option value="bounce">Elastic Bounce</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={
                    !selectedClip ||
                    (selectedClip.track !== "video" && selectedClip.track !== "overlay")
                  }
                  onClick={() => {
                    if (!selectedClip) return;
                    onApplyClipAnimation(selectedClip.id, {
                      preset: manualPreset,
                      intensity: manualIntensity,
                      speed: manualSpeed,
                      easing: manualEasing,
                    });
                  }}
                  className="py-1.5 px-2 rounded bg-white/8 hover:bg-white/14 text-[11px] font-medium text-slate-200 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  Selected Clip
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyAnimationToAllVisualClips({
                      preset: manualPreset,
                      intensity: manualIntensity,
                      speed: manualSpeed,
                      easing: manualEasing,
                    })
                  }
                  className="py-1.5 px-2 rounded bg-white/12 hover:bg-cyan-400 hover:text-slate-950 text-[11px] font-semibold text-slate-100 cursor-pointer transition-colors"
                >
                  Apply to All
                </button>
              </div>

              <div className="flex flex-col gap-1 pt-2 border-t border-white/8">
                <label htmlFor="animate-text-anim" className="text-xs text-slate-400">
                  Title Text Animation
                </label>
                <select
                  id="animate-text-anim"
                  value={textOverlayAnimation}
                  onChange={(e) =>
                    onChangeTextAnimation(e.target.value as TextAnimationPreset)
                  }
                  className="bg-[#161a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  {TEXT_ANIMATIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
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
                    const data = await postJson<{
                      captions?: { text: string; duration: number }[];
                    }>(
                      "/api/ai/subtitles",
                      {
                        text: voiceoverText,
                        maxWordsPerLine: wordsPerCaption,
                      },
                      "Failed to generate AI captions."
                    );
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
