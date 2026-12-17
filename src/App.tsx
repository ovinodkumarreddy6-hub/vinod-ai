import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { TopNavbar } from "./components/TopNavbar";
import { LeftSidebar } from "./components/LeftSidebar";
import { VideoPreviewStage } from "./components/VideoPreviewStage";
import { RightPropertiesPanel } from "./components/RightPropertiesPanel";
import { TimelinePanel } from "./components/TimelinePanel";
import { ExportModal } from "./components/ExportModal";
import { CloudProjectsModal } from "./components/CloudProjectsModal";
import {
  type CloudProjectRecord,
  auth,
  ensureUserProfile,
  saveCloudProject,
  signInWithGoogle,
  signOutUser,
} from "./firebase";
import type {
  AspectRatio,
  BackgroundEffect,
  ClipAnimation,
  EditorSnapshot,
  MediaItem,
  MusicPresetId,
  NoiseReductionSettings,
  ReframeMode,
  SidebarTab,
  SlideExplanation,
  TextOverlay,
  TimelineClip,
  TransitionType,
  VideoAdjustments,
} from "./types/editor";
import { MUSIC_PRESETS, audioEngine, speakText, stopSpeech } from "./utils/audioEngine";
import { uid } from "./utils/formatters";

const DEFAULT_ADJUSTMENTS: VideoAdjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blur: 0,
  grayscale: 0,
  opacity: 100,
};

const INITIAL_MEDIA: MediaItem[] = [
  {
    id: "media_tokyo",
    name: "Tokyo Rain Alley.jpg",
    type: "image",
    url: "/src/assets/images/sample_tokyo_night_1797510300781.jpg",
    duration: 5,
    isBuiltIn: true,
  },
  {
    id: "media_studio",
    name: "Director Studio.jpg",
    type: "image",
    url: "/src/assets/images/sample_creator_studio_1797510300240.jpg",
    duration: 5,
    isBuiltIn: true,
  },
  {
    id: "media_alpine",
    name: "Alpine Sunrise.jpg",
    type: "image",
    url: "/src/assets/images/sample_alpine_dawn_1797510300057.jpg",
    duration: 5,
    isBuiltIn: true,
  },
];

const INITIAL_SCRIPT =
  "Every great story starts with a single frame. Shape light, rhythm, and voice on one precision timeline.";

const INITIAL_CLIPS: TimelineClip[] = [
  {
    id: "clip_v1",
    track: "video",
    mediaId: "media_tokyo",
    name: "Tokyo Rain Alley.jpg",
    startTime: 0,
    duration: 5,
    trimStart: 0,
    speed: 1,
    volume: 1,
    muted: false,
    url: "/src/assets/images/sample_tokyo_night_1797510300781.jpg",
    clipKind: "image",
  },
  {
    id: "clip_v2",
    track: "video",
    mediaId: "media_studio",
    name: "Director Studio.jpg",
    startTime: 5,
    duration: 5,
    trimStart: 0,
    speed: 1,
    volume: 1,
    muted: false,
    url: "/src/assets/images/sample_creator_studio_1797510300240.jpg",
    clipKind: "image",
    transitionIn: { type: "crossfade", duration: 0.8 },
  },
  {
    id: "clip_v3",
    track: "video",
    mediaId: "media_alpine",
    name: "Alpine Sunrise.jpg",
    startTime: 10,
    duration: 5,
    trimStart: 0,
    speed: 1,
    volume: 1,
    muted: false,
    url: "/src/assets/images/sample_alpine_dawn_1797510300057.jpg",
    clipKind: "image",
    transitionIn: { type: "zoom-in", duration: 0.8 },
  },
  {
    id: "clip_s1",
    track: "subtitle",
    name: "Every great story starts with a single frame.",
    subtitleText: "Every great story starts with a single frame.",
    startTime: 0.4,
    duration: 4.2,
    trimStart: 0,
    speed: 1,
    volume: 1,
    muted: false,
    clipKind: "subtitle",
  },
  {
    id: "clip_s2",
    track: "subtitle",
    name: "Shape light, rhythm, and voice on one timeline.",
    subtitleText: "Shape light, rhythm, and voice on one timeline.",
    startTime: 5.2,
    duration: 4.4,
    trimStart: 0,
    speed: 1,
    volume: 1,
    muted: false,
    clipKind: "subtitle",
  },
];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [projectTitle, setProjectTitle] = useState("Untitled Sequence");
  const [activeTab, setActiveTab] = useState<SidebarTab>("animate");
  const [mediaLibrary, setMediaLibrary] = useState<MediaItem[]>(INITIAL_MEDIA);

  // Undoable editor state
  const [clips, setClips] = useState<TimelineClip[]>(INITIAL_CLIPS);
  const [selectedClipId, setSelectedClipId] = useState<string | null>("clip_v1");
  const [adjustments, setAdjustments] = useState<VideoAdjustments>(DEFAULT_ADJUSTMENTS);
  const [textOverlay, setTextOverlay] = useState<TextOverlay>({
    enabled: false,
    text: "EDITX STUDIO",
    fontSize: 36,
    color: "#ffffff",
    position: "top",
    backdrop: true,
    animation: "fade-up",
  });
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [reframeMode, setReframeMode] = useState<ReframeMode>("cover");
  const [bgEffect, setBgEffect] = useState<BackgroundEffect>({
    enabled: false,
    mode: "blur",
    intensity: 65,
  });
  const [noiseReduction, setNoiseReduction] = useState<NoiseReductionSettings>({
    enabled: false,
    strength: 50,
  });
  const [masterVolume, setMasterVolume] = useState<number>(0.85);
  const [masterMuted, setMasterMuted] = useState<boolean>(false);

  // Undo / Redo history
  const [past, setPast] = useState<EditorSnapshot[]>([]);
  const [future, setFuture] = useState<EditorSnapshot[]>([]);

  // Script & Voiceover text shared across tools
  const [scriptText, setScriptText] = useState<string>(INITIAL_SCRIPT);
  const [voiceoverText, setVoiceoverText] = useState<string>(INITIAL_SCRIPT);

  // Playback state
  const [playhead, setPlayhead] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);

  // Firebase Auth & Cloud Projects state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isProjectsOpen, setIsProjectsOpen] = useState<boolean>(false);
  const [activeCloudProjectId, setActiveCloudProjectId] = useState<string | null>(null);
  const [isSavingCloud, setIsSavingCloud] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string>("");

  const triggeredClipsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void ensureUserProfile({
          uid: nextUser.uid,
          displayName: nextUser.displayName,
          email: nextUser.email,
        }).catch(() => {});
      }
    });
    return unsubscribe;
  }, []);

  const handleSaveCloudProject = useCallback(
    async (asNew = false) => {
      if (!user) {
        setIsProjectsOpen(true);
        return;
      }
      setIsSavingCloud(true);
      try {
        const savedId = await saveCloudProject(
          user.uid,
          asNew ? null : activeCloudProjectId,
          {
            title: projectTitle,
            aspectRatio,
            reframeMode,
            scriptText,
            voiceoverText,
            adjustments,
            textOverlay,
            bgEffect,
            noiseReduction,
            clips,
          }
        );
        setActiveCloudProjectId(savedId);
        setSaveFeedback("Saved");
        window.setTimeout(() => setSaveFeedback(""), 2200);
      } finally {
        setIsSavingCloud(false);
      }
    },
    [
      user,
      activeCloudProjectId,
      projectTitle,
      aspectRatio,
      reframeMode,
      scriptText,
      voiceoverText,
      adjustments,
      textOverlay,
      bgEffect,
      noiseReduction,
      clips,
    ]
  );

  const handleLoadCloudProject = useCallback((project: CloudProjectRecord) => {
    setActiveCloudProjectId(project.id);
    setProjectTitle(project.title);
    setAspectRatio(project.aspectRatio);
    setReframeMode(project.reframeMode);
    setScriptText(project.scriptText);
    setVoiceoverText(project.voiceoverText);
    setAdjustments(project.adjustments);
    setTextOverlay(project.textOverlay);
    setBgEffect(project.bgEffect);
    setNoiseReduction(project.noiseReduction);
    setClips(project.clips || []);
    setSelectedClipId(project.clips?.[0]?.id ?? null);
    setPlayhead(0);
    setPast([]);
    setFuture([]);
  }, []);

  const totalDuration = useMemo(() => {
    if (clips.length === 0) return 15;
    return Math.max(
      15,
      ...clips.map((c) => c.startTime + c.duration)
    );
  }, [clips]);

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );

  const currentSnapshot = useCallback((): EditorSnapshot => {
    return {
      clips,
      adjustments,
      textOverlay,
      aspectRatio,
      reframeMode,
      bgEffect,
      noiseReduction,
      masterVolume,
      masterMuted,
    };
  }, [
    clips,
    adjustments,
    textOverlay,
    aspectRatio,
    reframeMode,
    bgEffect,
    noiseReduction,
    masterVolume,
    masterMuted,
  ]);

  const applySnapshot = useCallback((snap: EditorSnapshot) => {
    setClips(snap.clips);
    setAdjustments(snap.adjustments);
    setTextOverlay(snap.textOverlay);
    setAspectRatio(snap.aspectRatio);
    setReframeMode(snap.reframeMode);
    setBgEffect(snap.bgEffect);
    setNoiseReduction(snap.noiseReduction);
    setMasterVolume(snap.masterVolume);
    setMasterMuted(snap.masterMuted);
  }, []);

  const pushHistory = useCallback(() => {
    setPast((prev) => [...prev.slice(-39), currentSnapshot()]);
    setFuture([]);
  }, [currentSnapshot]);

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [currentSnapshot(), ...prev]);
    applySnapshot(previous);
  }, [past, currentSnapshot, applySnapshot]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev, currentSnapshot()]);
    applySnapshot(next);
  }, [future, currentSnapshot, applySnapshot]);

  // Sync audio engine master & noise reduction parameters
  useEffect(() => {
    audioEngine.setMasterVolume(masterVolume, masterMuted);
  }, [masterVolume, masterMuted]);

  useEffect(() => {
    audioEngine.setNoiseReduction(noiseReduction.enabled, noiseReduction.strength);
  }, [noiseReduction]);

  // Playback animation loop & voiceover/music/SFX triggering
  useEffect(() => {
    if (!isPlaying) {
      audioEngine.stopMusic();
      stopSpeech();
      triggeredClipsRef.current.clear();
      return;
    }

    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      setPlayhead((prev) => {
        const next = prev + dt;
        if (next >= totalDuration) {
          setIsPlaying(false);
          return 0;
        }

        // Trigger active music preset if present at playhead
        const activeMusic = clips.find(
          (c) =>
            c.track === "audio" &&
            c.clipKind === "music" &&
            !c.muted &&
            next >= c.startTime &&
            next < c.startTime + c.duration
        );
        if (activeMusic?.musicPreset && activeMusic.musicPreset !== "none" && !masterMuted) {
          audioEngine.startMusic(activeMusic.musicPreset, activeMusic.volume * masterVolume);
        } else {
          audioEngine.stopMusic();
        }

        // Trigger voiceover & SFX when playhead enters clip
        clips.forEach((c) => {
          if (
            c.track === "audio" &&
            !c.muted &&
            next >= c.startTime &&
            next < c.startTime + c.duration &&
            !triggeredClipsRef.current.has(c.id)
          ) {
            triggeredClipsRef.current.add(c.id);
            if (c.clipKind === "voiceover" && c.voiceover && !masterMuted) {
              speakText({
                text: c.voiceover.text,
                voiceURI: c.voiceover.voiceURI,
                lang: c.voiceover.lang,
                pitch: c.voiceover.pitch,
                rate: c.voiceover.rate * c.speed,
                volume: c.volume * masterVolume,
              });
            } else if (c.clipKind === "sfx" && c.sfxKind && !masterMuted) {
              audioEngine.playSfx(c.sfxKind, c.volume * masterVolume);
            }
          }
        });

        return next;
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDuration, clips, masterMuted, masterVolume]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";
      if (isEditingText) return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedClipId) {
        e.preventDefault();
        pushHistory();
        setClips((prev) => prev.filter((c) => c.id !== selectedClipId));
        setSelectedClipId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo, selectedClipId, pushHistory]);

  const handleUploadFiles = (files: FileList | File[]) => {
    Array.from(files).forEach((file) => {
      const url = URL.createObjectURL(file);
      const isVideo = file.type.startsWith("video/");
      const isAudio = file.type.startsWith("audio/");
      const type: MediaItem["type"] = isVideo ? "video" : isAudio ? "audio" : "image";

      const registerItem = (duration: number) => {
        const item: MediaItem = {
          id: uid("media"),
          name: file.name,
          type,
          url,
          duration: Math.max(1, Number(duration.toFixed(1))),
        };
        setMediaLibrary((prev) => [item, ...prev]);
      };

      if (isVideo || isAudio) {
        const probe = document.createElement(isVideo ? "video" : "audio");
        probe.preload = "metadata";
        probe.src = url;
        probe.onloadedmetadata = () => {
          registerItem(Number.isFinite(probe.duration) ? probe.duration : 6);
        };
        probe.onerror = () => registerItem(6);
      } else {
        registerItem(5);
      }
    });
  };

  const handleAddMediaToTimeline = (item: MediaItem) => {
    pushHistory();
    const targetTrack = item.type === "audio" ? "audio" : "video";
    const trackClips = clips.filter((c) => c.track === targetTrack);
    const endTime = trackClips.reduce(
      (max, c) => Math.max(max, c.startTime + c.duration),
      0
    );

    const newClip: TimelineClip = {
      id: uid("clip"),
      track: targetTrack,
      mediaId: item.id,
      name: item.name,
      startTime: Number(endTime.toFixed(2)),
      duration: item.duration,
      trimStart: 0,
      speed: 1,
      volume: 1,
      muted: false,
      url: item.url,
      clipKind: item.type,
    };

    setClips((prev) => [...prev, newClip]);
    setSelectedClipId(newClip.id);
  };

  const handleAddVoiceoverToTimeline = (config: {
    text: string;
    voiceURI: string;
    voiceName: string;
    lang: string;
    pitch: number;
    rate: number;
  }) => {
    pushHistory();
    const words = config.text.trim().split(/\s+/).filter(Boolean).length;
    const estimatedDuration = Math.max(2, Number(((words / 2.5) / config.rate).toFixed(1)));
    const audioEnd = clips
      .filter((c) => c.track === "audio")
      .reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);

    const voClip: TimelineClip = {
      id: uid("vo"),
      track: "audio",
      name: `VO: ${config.text.slice(0, 26)}${config.text.length > 26 ? "..." : ""}`,
      startTime: Number(audioEnd.toFixed(2)),
      duration: estimatedDuration,
      trimStart: 0,
      speed: 1,
      volume: 1,
      muted: false,
      clipKind: "voiceover",
      voiceover: config,
    };

    setClips((prev) => [...prev, voClip]);
    setSelectedClipId(voClip.id);
  };

  const handleGenerateAutoSubtitles = (sourceText: string, wordsPerCaption: number) => {
    const words = sourceText.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return;

    pushHistory();
    const chunks: string[] = [];
    for (let i = 0; i < words.length; i += wordsPerCaption) {
      chunks.push(words.slice(i, i + wordsPerCaption).join(" "));
    }

    const totalSpeechSec = Math.max(chunks.length * 2, words.length / 2.4);
    const perChunkSec = Number((totalSpeechSec / chunks.length).toFixed(2));

    let cursor = 0.2;
    const newSubClips: TimelineClip[] = chunks.map((chunk) => {
      const clip: TimelineClip = {
        id: uid("sub"),
        track: "subtitle",
        name: chunk,
        subtitleText: chunk,
        startTime: Number(cursor.toFixed(2)),
        duration: perChunkSec,
        trimStart: 0,
        speed: 1,
        volume: 1,
        muted: false,
        clipKind: "subtitle",
      };
      cursor += perChunkSec + 0.1;
      return clip;
    });

    setClips((prev) => [...prev.filter((c) => c.track !== "subtitle"), ...newSubClips]);
  };

  const handleRunMagicCut = () => {
    pushHistory();
    const videoClips = clips
      .filter((c) => c.track === "video")
      .sort((a, b) => a.startTime - b.startTime);

    let removedGaps = 0;
    let trimmedSeconds = 0;
    let cursor = 0;

    const compactedVideo = videoClips.map((clip) => {
      const gap = clip.startTime - cursor;
      if (gap > 0.15) {
        removedGaps += 1;
        trimmedSeconds += gap;
      }
      // Also trim slight trailing dead air (> 0.3s) on longer clips
      const updated: TimelineClip = {
        ...clip,
        startTime: Number(cursor.toFixed(2)),
      };
      cursor += updated.duration;
      return updated;
    });

    const otherClips = clips.filter((c) => c.track !== "video");
    setClips([...compactedVideo, ...otherClips]);
    return { removedGaps, trimmedSeconds };
  };

  const handleAddMusicPresetToTimeline = (
    presetId: Exclude<MusicPresetId, "none">,
    volume: number
  ) => {
    pushHistory();
    const preset = MUSIC_PRESETS.find((p) => p.id === presetId);
    const musicClip: TimelineClip = {
      id: uid("mus"),
      track: "audio",
      name: `Music: ${preset?.label ?? presetId}`,
      startTime: 0,
      duration: Math.max(10, totalDuration),
      trimStart: 0,
      speed: 1,
      volume,
      muted: false,
      clipKind: "music",
      musicPreset: presetId,
    };

    setClips((prev) => [
      ...prev.filter((c) => c.clipKind !== "music"),
      musicClip,
    ]);
    setSelectedClipId(musicClip.id);
  };

  const handleAddSfxToTimeline = (kind: "whoosh" | "chime" | "snap") => {
    pushHistory();
    const sfxClip: TimelineClip = {
      id: uid("sfx"),
      track: "audio",
      name: `SFX: ${kind.toUpperCase()}`,
      startTime: Number(playhead.toFixed(2)),
      duration: 1.0,
      trimStart: 0,
      speed: 1,
      volume: 0.75,
      muted: false,
      clipKind: "sfx",
      sfxKind: kind,
    };
    setClips((prev) => [...prev, sfxClip]);
    setSelectedClipId(sfxClip.id);
  };

  const handleMoveClip = (id: string, newStartTime: number) => {
    setClips((prev) =>
      prev.map((c) => (c.id === id ? { ...c, startTime: newStartTime } : c))
    );
  };

  const handleSplitAtPlayhead = () => {
    const target =
      (selectedClip &&
      playhead > selectedClip.startTime + 0.2 &&
      playhead < selectedClip.startTime + selectedClip.duration - 0.2
        ? selectedClip
        : clips.find(
            (c) =>
              playhead > c.startTime + 0.2 &&
              playhead < c.startTime + c.duration - 0.2
          )) ?? null;

    if (!target) return;
    pushHistory();

    const firstDur = Number((playhead - target.startTime).toFixed(2));
    const secondDur = Number((target.duration - firstDur).toFixed(2));

    const firstClip: TimelineClip = {
      ...target,
      duration: firstDur,
    };
    const secondClip: TimelineClip = {
      ...target,
      id: uid("clip"),
      startTime: Number(playhead.toFixed(2)),
      duration: secondDur,
      trimStart: Number((target.trimStart + firstDur * target.speed).toFixed(2)),
    };

    setClips((prev) =>
      prev.flatMap((c) => (c.id === target.id ? [firstClip, secondClip] : [c]))
    );
    setSelectedClipId(secondClip.id);
  };

  const handleDuplicateSelected = () => {
    if (!selectedClip) return;
    pushHistory();
    const copy: TimelineClip = {
      ...selectedClip,
      id: uid("clip"),
      startTime: Number((selectedClip.startTime + selectedClip.duration + 0.2).toFixed(2)),
    };
    setClips((prev) => [...prev, copy]);
    setSelectedClipId(copy.id);
  };

  const handleDeleteSelected = () => {
    if (!selectedClipId) return;
    pushHistory();
    setClips((prev) => prev.filter((c) => c.id !== selectedClipId));
    setSelectedClipId(null);
  };

  return (
    <div className="relative h-screen w-screen flex flex-col bg-[#05070a] text-slate-100 overflow-hidden">
      <img
        src="/assets/aistudio/ai_bb5c067d.jpeg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center opacity-55"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#06090d]/60 via-[#06090d]/35 to-[#06090d]/75"
      />

      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
        <TopNavbar
        projectTitle={projectTitle}
        onProjectTitleChange={setProjectTitle}
        aspectRatio={aspectRatio}
        playhead={playhead}
        totalDuration={totalDuration}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenExport={() => setIsExportOpen(true)}
        user={user}
        authReady={authReady}
        isSavingCloud={isSavingCloud}
        saveFeedback={saveFeedback}
        onOpenProjects={() => setIsProjectsOpen(true)}
        onQuickSave={() => void handleSaveCloudProject(false)}
        onSignIn={() => void signInWithGoogle().catch(() => {})}
        onSignOut={() => void signOutUser().catch(() => {})}
      />

      {/* Main 3-Panel Studio Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        <LeftSidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          mediaLibrary={mediaLibrary}
          onUploadFiles={handleUploadFiles}
          onAddMediaToTimeline={handleAddMediaToTimeline}
          voiceoverText={voiceoverText}
          onVoiceoverTextChange={setVoiceoverText}
          onAddVoiceoverToTimeline={handleAddVoiceoverToTimeline}
          onAddGeneratedVoiceAudio={(url, name, duration, syncSubtitles, sourceText) => {
            pushHistory();
            const mediaId = uid("media_vo");
            const safeDuration = Math.max(1, Number(duration.toFixed(1)));
            setMediaLibrary((prev) => [
              { id: mediaId, name, type: "audio", url, duration: safeDuration },
              ...prev,
            ]);
            const audioEnd = clips
              .filter((c) => c.track === "audio")
              .reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);
            const audioClip: TimelineClip = {
              id: uid("vo_wav"),
              track: "audio",
              mediaId,
              name,
              startTime: Number(audioEnd.toFixed(2)),
              duration: safeDuration,
              trimStart: 0,
              speed: 1,
              volume: 1,
              muted: false,
              url,
              clipKind: "audio",
            };
            setClips((prev) => [...prev, audioClip]);
            setSelectedClipId(audioClip.id);
            if (syncSubtitles && sourceText.trim()) {
              handleGenerateAutoSubtitles(sourceText, 6);
            }
          }}
          onGenerateAutoSubtitles={handleGenerateAutoSubtitles}
          onApplyAICaptions={(captions) => {
            if (captions.length === 0) return;
            pushHistory();
            let cursor = 0.2;
            const newSubs: TimelineClip[] = captions.map((cap) => {
              const dur = Math.max(1.2, Number((cap.duration || 2.5).toFixed(2)));
              const clip: TimelineClip = {
                id: uid("sub"),
                track: "subtitle",
                name: cap.text,
                subtitleText: cap.text,
                startTime: Number(cursor.toFixed(2)),
                duration: dur,
                trimStart: 0,
                speed: 1,
                volume: 1,
                muted: false,
                clipKind: "subtitle",
              };
              cursor += dur + 0.1;
              return clip;
            });
            setClips((prev) => [...prev.filter((c) => c.track !== "subtitle"), ...newSubs]);
          }}
          subtitleCount={clips.filter((c) => c.track === "subtitle").length}
          scriptText={scriptText}
          onScriptTextChange={setScriptText}
          onSendScriptToVoiceover={(text) => {
            setVoiceoverText(text);
            setActiveTab("voiceover");
          }}
          bgEffect={bgEffect}
          onUpdateBgEffect={(next) => {
            pushHistory();
            setBgEffect(next);
          }}
          timelineClips={clips}
          onRunMagicCut={handleRunMagicCut}
          aspectRatio={aspectRatio}
          reframeMode={reframeMode}
          onChangeAspectRatio={(ratio) => {
            pushHistory();
            setAspectRatio(ratio);
          }}
          onChangeReframeMode={(mode) => {
            pushHistory();
            setReframeMode(mode);
          }}
          noiseReduction={noiseReduction}
          onUpdateNoiseReduction={(next) => {
            pushHistory();
            setNoiseReduction(next);
          }}
          onAddPhotoToTimeline={(item, target, duration, motion) => {
            pushHistory();
            const laneClips = clips.filter((c) => c.track === target);
            const endTime =
              target === "overlay"
                ? playhead
                : laneClips.reduce(
                    (max, c) => Math.max(max, c.startTime + c.duration),
                    0
                  );
            const photoClip: TimelineClip = {
              id: uid(target === "overlay" ? "pic" : "scene"),
              track: target,
              mediaId: item.id,
              name: item.name,
              startTime: Number(endTime.toFixed(2)),
              duration: Math.max(1, duration),
              trimStart: 0,
              speed: 1,
              volume: 1,
              muted: false,
              url: item.url,
              clipKind: "image",
              transform: {
                x: target === "overlay" ? 22 : 0,
                y: target === "overlay" ? -18 : 0,
                scale: target === "overlay" ? 0.36 : 1,
                rotation: 0,
                borderRadius: target === "overlay" ? 12 : 0,
                motion,
              },
            };
            setClips((prev) => [...prev, photoClip]);
            setSelectedClipId(photoClip.id);
          }}
          onBuildSlidesOnTimeline={(
            deckTitle,
            slides,
            syncSubtitles,
            itemLabel = "Slide",
            options
          ) => {
            if (slides.length === 0) return;
            pushHistory();
            const newMedia: MediaItem[] = [];
            const nextClips: TimelineClip[] = [];
            let cursor = 0;

            const pacingMode = options?.pacingMode ?? "short";
            const transitionStyle = options?.transitionStyle ?? "auto";
            const autoTransitions: TransitionType[] = [
              "crossfade",
              "slide-left",
              "zoom-in",
              "crossfade",
              "slide-right",
            ];

            slides.forEach((slide, idx) => {
              const words = slide.narration.trim().split(/\s+/).filter(Boolean);
              const rawDur = Number(slide.durationSeconds) || (pacingMode === "short" ? 4.5 : 7);
              const dur =
                pacingMode === "short"
                  ? Math.max(3.2, Math.min(7, Number(rawDur.toFixed(1))))
                  : Math.max(4, Number(rawDur.toFixed(1)));
              // Fit spoken voiceover cleanly within slide duration so slides auto-change on cue
              const neededRate = words.length > 0 ? (words.length / 2.65) / Math.max(2.5, dur - 0.4) : 1;
              const speechRate = Number(
                Math.max(pacingMode === "short" ? 1.08 : 0.95, Math.min(1.38, neededRate)).toFixed(2)
              );

              const mediaId = uid("slide_media");
              const slideName = `${itemLabel} ${slide.slideNumber}: ${slide.slideTitle}`;
              newMedia.push({
                id: mediaId,
                name: slideName,
                type: "image",
                url: slide.resolvedUrl,
                duration: dur,
              });

              const resolvedTransitionType: TransitionType =
                idx === 0 || transitionStyle === "none"
                  ? "none"
                  : transitionStyle === "auto"
                    ? autoTransitions[(idx - 1) % autoTransitions.length]
                    : transitionStyle;

              nextClips.push({
                id: uid("slide_v"),
                track: "video",
                mediaId,
                name: slideName,
                startTime: Number(cursor.toFixed(2)),
                duration: dur,
                trimStart: 0,
                speed: 1,
                volume: 1,
                muted: false,
                url: slide.resolvedUrl,
                clipKind: "image",
                transform: {
                  x: 0,
                  y: 0,
                  scale: 1,
                  rotation: 0,
                  borderRadius: 0,
                  motion: idx % 2 === 0 ? "zoom-in" : "pan-left",
                },
                animation: {
                  preset: idx === 0 ? "fade-in" : idx % 3 === 1 ? "ken-burns" : "zoom-pop",
                  intensity: 45,
                  speed: 1.1,
                  easing: "smooth",
                },
                transitionIn:
                  resolvedTransitionType === "none"
                    ? undefined
                    : {
                        type: resolvedTransitionType,
                        duration: Number(Math.min(0.75, dur * 0.35).toFixed(2)),
                      },
              });

              if (slide.narration.trim()) {
                nextClips.push({
                  id: uid("slide_vo"),
                  track: "audio",
                  name: `${itemLabel} ${slide.slideNumber} Explanation`,
                  startTime: Number(cursor.toFixed(2)),
                  duration: dur,
                  trimStart: 0,
                  speed: 1,
                  volume: 1,
                  muted: false,
                  clipKind: "voiceover",
                  voiceover: {
                    text: slide.narration,
                    voiceURI: "",
                    voiceName: "System Default",
                    lang: "en-US",
                    pitch: 1,
                    rate: speechRate,
                  },
                });

                if (syncSubtitles && words.length > 0) {
                  const wordsPerChunk = 6;
                  const chunks: string[] = [];
                  for (let w = 0; w < words.length; w += wordsPerChunk) {
                    chunks.push(words.slice(w, w + wordsPerChunk).join(" "));
                  }
                  const chunkDur = Number((dur / chunks.length).toFixed(2));
                  chunks.forEach((chunkText, cIdx) => {
                    nextClips.push({
                      id: uid("slide_sub"),
                      track: "subtitle",
                      name: chunkText,
                      subtitleText: chunkText,
                      startTime: Number((cursor + cIdx * chunkDur).toFixed(2)),
                      duration: Number(Math.max(0.8, chunkDur - 0.05).toFixed(2)),
                      trimStart: 0,
                      speed: 1,
                      volume: 1,
                      muted: false,
                      clipKind: "subtitle",
                    });
                  });
                }
              }

              cursor += dur;
            });

            const combinedNarration = slides
              .map((s) => s.narration.trim())
              .filter(Boolean)
              .join(" ");

            setMediaLibrary((prev) => [...newMedia.reverse(), ...prev]);
            setClips(nextClips);
            setSelectedClipId(nextClips[0]?.id ?? null);
            setPlayhead(0);
            setIsPlaying(Boolean(options?.autoPlay ?? true));
            if (deckTitle.trim() && projectTitle === "Untitled Sequence") {
              setProjectTitle(deckTitle.trim());
            }
            if (combinedNarration) {
              setScriptText(combinedNarration);
              setVoiceoverText(combinedNarration);
            }
          }}
          onAddSingleSlideToTimeline={(slide, itemLabel = "Slide") => {
            pushHistory();
            const dur = Math.max(3, Number(slide.durationSeconds) || 6);
            const mediaId = uid("slide_media");
            const slideName = `${itemLabel} ${slide.slideNumber}: ${slide.slideTitle}`;
            const startTime = Number(
              clips
                .filter((c) => c.track === "video")
                .reduce((max, c) => Math.max(max, c.startTime + c.duration), 0)
                .toFixed(2)
            );

            setMediaLibrary((prev) => [
              {
                id: mediaId,
                name: slideName,
                type: "image",
                url: slide.resolvedUrl,
                duration: dur,
              },
              ...prev,
            ]);

            const slideVideoClip: TimelineClip = {
              id: uid("slide_v"),
              track: "video",
              mediaId,
              name: slideName,
              startTime,
              duration: dur,
              trimStart: 0,
              speed: 1,
              volume: 1,
              muted: false,
              url: slide.resolvedUrl,
              clipKind: "image",
              transform: {
                x: 0,
                y: 0,
                scale: 1,
                rotation: 0,
                borderRadius: 0,
                motion: "zoom-in",
              },
            };

            const added: TimelineClip[] = [slideVideoClip];

            if (slide.narration.trim()) {
              added.push({
                id: uid("slide_vo"),
                track: "audio",
                name: `${itemLabel} ${slide.slideNumber} Explanation`,
                startTime,
                duration: dur,
                trimStart: 0,
                speed: 1,
                volume: 1,
                muted: false,
                clipKind: "voiceover",
                voiceover: {
                  text: slide.narration,
                  voiceURI: "",
                  voiceName: "System Default",
                  lang: "en-US",
                  pitch: 1,
                  rate: 1,
                },
              });
              added.push({
                id: uid("slide_sub"),
                track: "subtitle",
                name: slide.narration,
                subtitleText: slide.narration,
                startTime,
                duration: dur,
                trimStart: 0,
                speed: 1,
                volume: 1,
                muted: false,
                clipKind: "subtitle",
              });
            }

            setClips((prev) => [...prev, ...added]);
            setSelectedClipId(slideVideoClip.id);
          }}
          selectedClip={selectedClip}
          textOverlayText={textOverlay.text}
          textOverlayAnimation={textOverlay.animation ?? "none"}
          onApplyClipAnimation={(clipId, animation) => {
            pushHistory();
            setClips((prev) =>
              prev.map((c) => (c.id === clipId ? { ...c, animation } : c))
            );
          }}
          onApplyAnimationToAllVisualClips={(animation) => {
            pushHistory();
            setClips((prev) =>
              prev.map((c) =>
                c.track === "video" || c.track === "overlay" ? { ...c, animation } : c
              )
            );
          }}
          onApplyAIChoreography={(clipAnimations, textAnimation) => {
            pushHistory();
            const map = new Map<string, ClipAnimation>(
              clipAnimations.map((a) => [a.clipId, a.animation])
            );
            setClips((prev) =>
              prev.map((c) => {
                const anim = map.get(c.id);
                return anim ? { ...c, animation: anim } : c;
              })
            );
            setTextOverlay((prev) => ({ ...prev, animation: textAnimation }));
          }}
          onChangeTextAnimation={(anim) => {
            pushHistory();
            setTextOverlay((prev) => ({ ...prev, animation: anim }));
          }}
          onPreviewFromStart={() => {
            setPlayhead(0);
            setIsPlaying(true);
          }}
          onAddMusicPresetToTimeline={handleAddMusicPresetToTimeline}
          onAddSfxToTimeline={handleAddSfxToTimeline}
        />

        <VideoPreviewStage
          canvasRef={canvasRef}
          clips={clips}
          playhead={playhead}
          totalDuration={totalDuration}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSeek={(t) => setPlayhead(Math.max(0, Math.min(totalDuration, t)))}
          aspectRatio={aspectRatio}
          reframeMode={reframeMode}
          onChangeAspectRatio={(ratio) => {
            pushHistory();
            setAspectRatio(ratio);
          }}
          adjustments={adjustments}
          bgEffect={bgEffect}
          textOverlay={textOverlay}
          masterVolume={masterVolume}
          masterMuted={masterMuted}
          onToggleMasterMute={() => setMasterMuted((m) => !m)}
        />

        <RightPropertiesPanel
          adjustments={adjustments}
          onUpdateAdjustments={setAdjustments}
          onResetAdjustments={() => {
            pushHistory();
            setAdjustments(DEFAULT_ADJUSTMENTS);
          }}
          textOverlay={textOverlay}
          onUpdateTextOverlay={setTextOverlay}
          selectedClip={selectedClip}
          onUpdateClip={(id, patch) => {
            setClips((prev) =>
              prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
            );
          }}
          masterVolume={masterVolume}
          masterMuted={masterMuted}
          onUpdateMasterVolume={(v) => {
            setMasterVolume(v);
            if (v > 0 && masterMuted) setMasterMuted(false);
          }}
          onToggleMasterMute={() => setMasterMuted((m) => !m)}
          projectTitle={projectTitle}
          scriptContext={voiceoverText || scriptText}
          onApplyAIEnhance={(grade, hook) => {
            pushHistory();
            setAdjustments({
              ...adjustments,
              brightness: Math.round(grade.brightness),
              contrast: Math.round(grade.contrast),
              saturation: Math.round(grade.saturation),
              grayscale: Math.round(grade.grayscale),
            });
            setTextOverlay({
              ...textOverlay,
              enabled: true,
              text: hook.title,
              color: hook.color,
            });
          }}
          onPreviewTransition={(clipStartTime) => {
            setPlayhead(Math.max(0, clipStartTime - 0.6));
            setIsPlaying(true);
          }}
        />
      </main>

      <TimelinePanel
        clips={clips}
        selectedClipId={selectedClipId}
        playhead={playhead}
        totalDuration={totalDuration}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onSelectClip={setSelectedClipId}
        onSeek={(t) => setPlayhead(Math.max(0, Math.min(totalDuration, t)))}
        onMoveClip={handleMoveClip}
        onUpdateClipTransition={(clipId, transitionIn) => {
          pushHistory();
          setClips((prev) =>
            prev.map((c) => (c.id === clipId ? { ...c, transitionIn } : c))
          );
        }}
        onPreviewTransition={(clipStartTime) => {
          setPlayhead(Math.max(0, clipStartTime - 0.6));
          setIsPlaying(true);
        }}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onDuplicateSelected={handleDuplicateSelected}
        onDeleteSelected={handleDeleteSelected}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        projectTitle={projectTitle}
        aspectRatio={aspectRatio}
        totalDuration={totalDuration}
        clips={clips}
        scriptText={scriptText}
        canvasRef={canvasRef}
        onDriveExportFrame={(t) => setPlayhead(t)}
        onStopPlayback={() => setIsPlaying(false)}
      />

      <CloudProjectsModal
        isOpen={isProjectsOpen}
        onClose={() => setIsProjectsOpen(false)}
        user={user}
        authReady={authReady}
        activeProjectId={activeCloudProjectId}
        onSaveCurrentProject={handleSaveCloudProject}
        onLoadProject={handleLoadCloudProject}
      />
      </div>
    </div>
  );
}
