export type AspectRatio = "16:9" | "9:16" | "1:1";

export type ReframeMode = "cover" | "contain-blur";

export type SidebarTab =
  | "media"
  | "photos"
  | "slides"
  | "animate"
  | "voiceover"
  | "subtitles"
  | "script"
  | "bg-remover"
  | "magic-cut"
  | "reframe"
  | "noise-reduction"
  | "music";

export interface SlideExplanation {
  slideNumber: number;
  slideTitle: string;
  explanation?: string;
  diagramExplanation?: string;
  keyPoints: string[];
  narration: string;
  durationSeconds: number;
  imageUrl?: string;
}

export interface TaskExplanation {
  taskNumber: number;
  taskTitle: string;
  priority: "High" | "Medium" | "Low";
  estimatedEffort: string;
  steps: string[];
  explanation: string;
  narration: string;
  durationSeconds: number;
}

export type TrackType = "video" | "overlay" | "audio" | "subtitle";

export type MusicPresetId = "none" | "lofi" | "corporate" | "epic" | "upbeat";

export interface VideoAdjustments {
  brightness: number; // 0 to 200 (default 100)
  contrast: number; // 0 to 200 (default 100)
  saturation: number; // 0 to 200 (default 100)
  blur: number; // 0 to 20 px (default 0)
  grayscale: number; // 0 to 100 % (default 0)
  opacity: number; // 0 to 100 % (default 100)
}

export interface ClipTransform {
  x: number; // -50 to 50 (% offset from center)
  y: number; // -50 to 50 (% offset from center)
  scale: number; // 0.2 to 2.5
  rotation: number; // -180 to 180 deg
  borderRadius: number; // 0 to 48 px
  motion: "none" | "zoom-in" | "zoom-out" | "pan-left";
}

export interface BackgroundEffect {
  enabled: boolean;
  mode: "blur" | "cutout" | "studio-dark";
  intensity: number; // 0 to 100
}

export type ClipAnimationPreset =
  | "none"
  | "fade-in"
  | "slide-up"
  | "slide-left"
  | "zoom-pop"
  | "ken-burns"
  | "bounce-in"
  | "rotate-in"
  | "pulse"
  | "glitch-flash";

export type TextAnimationPreset =
  | "none"
  | "fade-up"
  | "pop-in"
  | "typewriter"
  | "slide-left";

export type TransitionType =
  | "none"
  | "crossfade"
  | "slide-left"
  | "slide-right"
  | "zoom-in"
  | "zoom-out";

export interface ClipTransition {
  type: TransitionType;
  duration: number; // seconds, 0.3 to 2.0
}

export interface ClipAnimation {
  preset: ClipAnimationPreset;
  intensity: number; // 0 to 100
  speed: number; // 0.5 to 2.0
  easing: "smooth" | "snappy" | "bounce";
}

export interface TextOverlay {
  enabled: boolean;
  text: string;
  fontSize: number; // 18 to 72
  color: string;
  position: "top" | "center" | "bottom";
  backdrop: boolean;
  animation?: TextAnimationPreset;
}

export interface NoiseReductionSettings {
  enabled: boolean;
  strength: number; // 0 to 100
}

export interface MediaItem {
  id: string;
  name: string;
  type: "video" | "image" | "audio";
  url: string;
  duration: number;
  isBuiltIn?: boolean;
}

export interface VoiceoverConfig {
  text: string;
  voiceURI: string;
  voiceName: string;
  lang: string;
  pitch: number; // 0.5 to 2
  rate: number; // 0.5 to 2
}

export interface TimelineClip {
  id: string;
  track: TrackType;
  mediaId?: string;
  name: string;
  startTime: number;
  duration: number;
  trimStart: number;
  speed: number;
  volume: number; // 0 to 1
  muted: boolean;
  url?: string;
  clipKind: "video" | "image" | "audio" | "voiceover" | "music" | "sfx" | "subtitle";
  subtitleText?: string;
  voiceover?: VoiceoverConfig;
  musicPreset?: MusicPresetId;
  sfxKind?: "whoosh" | "chime" | "snap";
  transform?: ClipTransform;
  clipAdjustments?: Partial<VideoAdjustments>;
  animation?: ClipAnimation;
  transitionIn?: ClipTransition;
}

export interface EditorSnapshot {
  clips: TimelineClip[];
  adjustments: VideoAdjustments;
  textOverlay: TextOverlay;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  bgEffect: BackgroundEffect;
  noiseReduction: NoiseReductionSettings;
  masterVolume: number;
  masterMuted: boolean;
}
