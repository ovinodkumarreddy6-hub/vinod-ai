import { useEffect, useRef } from "react";
import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  AspectRatio,
  BackgroundEffect,
  ReframeMode,
  TextOverlay,
  TimelineClip,
  VideoAdjustments,
} from "../types/editor";
import { formatTimecode } from "../utils/formatters";

interface VideoPreviewStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  clips: TimelineClip[];
  playhead: number;
  totalDuration: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  adjustments: VideoAdjustments;
  bgEffect: BackgroundEffect;
  textOverlay: TextOverlay;
  masterVolume: number;
  masterMuted: boolean;
  onToggleMasterMute: () => void;
}

export function getCanvasResolution(
  aspectRatio: AspectRatio,
  scale: "preview" | "720p" | "1080p" | "4k" = "preview"
): { width: number; height: number } {
  const baseHeights: Record<typeof scale, number> = {
    preview: 540,
    "720p": 720,
    "1080p": 1080,
    "4k": 2160,
  };
  const h = baseHeights[scale];
  if (aspectRatio === "9:16") {
    return { width: Math.round((h * 9) / 16), height: h };
  }
  if (aspectRatio === "1:1") {
    return { width: h, height: h };
  }
  return { width: Math.round((h * 16) / 9), height: h };
}

export function VideoPreviewStage({
  canvasRef,
  clips,
  playhead,
  totalDuration,
  isPlaying,
  onTogglePlay,
  onSeek,
  aspectRatio,
  reframeMode,
  onChangeAspectRatio,
  adjustments,
  bgEffect,
  textOverlay,
  masterVolume,
  masterMuted,
  onToggleMasterMute,
}: VideoPreviewStageProps) {
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videoCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const audioCacheRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  // Sync HTMLVideoElement & HTMLAudioElement sources cleanly
  useEffect(() => {
    const activeVideoClip = clips.find(
      (c) =>
        c.track === "video" &&
        c.clipKind === "video" &&
        c.url &&
        playhead >= c.startTime &&
        playhead <= c.startTime + c.duration
    );

    videoCacheRef.current.forEach((videoEl, url) => {
      if (!activeVideoClip || activeVideoClip.url !== url) {
        if (!videoEl.paused) videoEl.pause();
      }
    });

    if (activeVideoClip?.url) {
      let videoEl = videoCacheRef.current.get(activeVideoClip.url);
      if (!videoEl) {
        videoEl = document.createElement("video");
        videoEl.src = activeVideoClip.url;
        videoEl.crossOrigin = "anonymous";
        videoEl.playsInline = true;
        videoEl.preload = "auto";
        videoCacheRef.current.set(activeVideoClip.url, videoEl);
      }
      const targetTime =
        activeVideoClip.trimStart + (playhead - activeVideoClip.startTime) * activeVideoClip.speed;
      videoEl.playbackRate = activeVideoClip.speed;
      videoEl.volume = masterMuted || activeVideoClip.muted ? 0 : activeVideoClip.volume * masterVolume;

      if (Math.abs(videoEl.currentTime - targetTime) > 0.25) {
        try {
          videoEl.currentTime = Math.max(0, targetTime);
        } catch {
          // Ignore seek before metadata loaded
        }
      }
      if (isPlaying && videoEl.paused) {
        void videoEl.play().catch(() => {});
      } else if (!isPlaying && !videoEl.paused) {
        videoEl.pause();
      }
    }

    // Sync uploaded audio clips
    const activeAudioClips = clips.filter(
      (c) =>
        c.track === "audio" &&
        c.clipKind === "audio" &&
        c.url &&
        playhead >= c.startTime &&
        playhead <= c.startTime + c.duration
    );
    const activeUrls = new Set(activeAudioClips.map((c) => c.url!));

    audioCacheRef.current.forEach((audioEl, url) => {
      if (!activeUrls.has(url) && !audioEl.paused) {
        audioEl.pause();
      }
    });

    activeAudioClips.forEach((clip) => {
      if (!clip.url) return;
      let audioEl = audioCacheRef.current.get(clip.url);
      if (!audioEl) {
        audioEl = document.createElement("audio");
        audioEl.src = clip.url;
        audioEl.preload = "auto";
        audioCacheRef.current.set(clip.url, audioEl);
      }
      const targetTime = clip.trimStart + (playhead - clip.startTime) * clip.speed;
      audioEl.playbackRate = clip.speed;
      audioEl.volume = masterMuted || clip.muted ? 0 : clip.volume * masterVolume;

      if (Math.abs(audioEl.currentTime - targetTime) > 0.28) {
        try {
          audioEl.currentTime = Math.max(0, targetTime);
        } catch {
          // Ignore seek before ready
        }
      }
      if (isPlaying && audioEl.paused) {
        void audioEl.play().catch(() => {});
      } else if (!isPlaying && !audioEl.paused) {
        audioEl.pause();
      }
    });
  }, [clips, playhead, isPlaying, masterMuted, masterVolume]);

  // Draw frame to canvas on any visual change or playback tick
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { width, height } = getCanvasResolution(aspectRatio, "preview");
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);

      // Base studio matte backdrop
      if (bgEffect.enabled && bgEffect.mode === "cutout") {
        const checker = 16;
        for (let y = 0; y < height; y += checker) {
          for (let x = 0; x < width; x += checker) {
            ctx.fillStyle = ((x / checker + y / checker) % 2 === 0) ? "#161a23" : "#1d222e";
            ctx.fillRect(x, y, checker, checker);
          }
        }
      } else {
        ctx.fillStyle = "#080a0f";
        ctx.fillRect(0, 0, width, height);
      }

      const activeVideo = clips.find(
        (c) => c.track === "video" && playhead >= c.startTime && playhead < c.startTime + c.duration
      );

      let mediaSource: HTMLImageElement | HTMLVideoElement | null = null;
      let srcW = 16;
      let srcH = 9;

      if (activeVideo?.url) {
        if (activeVideo.clipKind === "image") {
          let img = imageCacheRef.current.get(activeVideo.url);
          if (!img) {
            img = new Image();
            img.crossOrigin = "anonymous";
            img.src = activeVideo.url;
            img.onload = () => drawFrame();
            imageCacheRef.current.set(activeVideo.url, img);
          }
          if (img.complete && img.naturalWidth > 0) {
            mediaSource = img;
            srcW = img.naturalWidth;
            srcH = img.naturalHeight;
          }
        } else if (activeVideo.clipKind === "video") {
          const vid = videoCacheRef.current.get(activeVideo.url);
          if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
            mediaSource = vid;
            srcW = vid.videoWidth;
            srcH = vid.videoHeight;
          }
        }
      }

      const buildClipFilter = (clip?: TimelineClip | null) => {
        const cAdj = clip?.clipAdjustments;
        const b = Math.round((adjustments.brightness * (cAdj?.brightness ?? 100)) / 100);
        const c = Math.round((adjustments.contrast * (cAdj?.contrast ?? 100)) / 100);
        const s = Math.round((adjustments.saturation * (cAdj?.saturation ?? 100)) / 100);
        const bl = adjustments.blur + (cAdj?.blur ?? 0);
        const g = Math.min(100, adjustments.grayscale + (cAdj?.grayscale ?? 0));
        const op = ((adjustments.opacity / 100) * ((cAdj?.opacity ?? 100) / 100));
        return {
          filter: `brightness(${b}%) contrast(${c}%) saturate(${s}%) blur(${bl}px) grayscale(${g}%)`,
          alpha: op,
        };
      };

      const { filter: filterStr, alpha: videoAlpha } = buildClipFilter(activeVideo);

      if (mediaSource && activeVideo) {
        const clipProgress =
          (playhead - activeVideo.startTime) / Math.max(0.1, activeVideo.duration);
        const tf = activeVideo.transform;
        const motionMode = tf?.motion ?? (activeVideo.clipKind === "image" ? "zoom-in" : "none");
        const motionScale =
          motionMode === "zoom-in"
            ? 1 + clipProgress * 0.08
            : motionMode === "zoom-out"
              ? 1.08 - clipProgress * 0.08
              : 1;
        const motionPanX = motionMode === "pan-left" ? -clipProgress * width * 0.04 : 0;

        const drawScaled = (mode: "cover" | "contain", extraFilter = "") => {
          const ratioSrc = srcW / srcH;
          const ratioDst = width / height;
          let drawW = width;
          let drawH = height;
          if (mode === "cover") {
            if (ratioSrc > ratioDst) {
              drawH = height;
              drawW = height * ratioSrc;
            } else {
              drawW = width;
              drawH = width / ratioSrc;
            }
          } else {
            if (ratioSrc > ratioDst) {
              drawW = width;
              drawH = width / ratioSrc;
            } else {
              drawH = height;
              drawW = height * ratioSrc;
            }
          }
          const userScale = tf?.scale ?? 1;
          drawW *= motionScale * userScale;
          drawH *= motionScale * userScale;
          const offsetX = ((tf?.x ?? 0) / 100) * width + motionPanX;
          const offsetY = ((tf?.y ?? 0) / 100) * height;
          const rotRad = ((tf?.rotation ?? 0) * Math.PI) / 180;

          ctx.save();
          ctx.translate(width / 2 + offsetX, height / 2 + offsetY);
          if (rotRad !== 0) ctx.rotate(rotRad);
          ctx.globalAlpha = videoAlpha;
          ctx.filter = extraFilter ? `${filterStr} ${extraFilter}` : filterStr;
          ctx.drawImage(mediaSource!, -drawW / 2, -drawH / 2, drawW, drawH);
          ctx.restore();
        };

        // Background blur fill for Auto Reframe Fit+Blur or Background Remover Depth Blur
        if (reframeMode === "contain-blur" && !bgEffect.enabled) {
          drawScaled("cover", "blur(22px) brightness(55%)");
          drawScaled("contain");
        } else if (bgEffect.enabled) {
          if (bgEffect.mode === "blur") {
            const blurPx = Math.round((bgEffect.intensity / 100) * 18);
            drawScaled(reframeMode === "cover" ? "cover" : "contain", `blur(${blurPx}px)`);
          }
          // Draw crisp center subject region with soft feathered mask
          ctx.save();
          ctx.beginPath();
          const rx = width * (0.28 + (1 - bgEffect.intensity / 100) * 0.14);
          const ry = height * (0.4 + (1 - bgEffect.intensity / 100) * 0.08);
          ctx.ellipse(width / 2, height * 0.52, rx, ry, 0, 0, Math.PI * 2);
          ctx.clip();
          drawScaled(reframeMode === "cover" ? "cover" : "contain");
          ctx.restore();
        } else {
          drawScaled(reframeMode === "cover" ? "cover" : "contain");
        }
      } else {
        // Empty frame state
        ctx.fillStyle = "#11151e";
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = "#64748b";
        ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("No active video clip at playhead", width / 2, height / 2 - 6);
        ctx.fillStyle = "#475569";
        ctx.font = '400 12px "DM Sans", sans-serif';
        ctx.fillText("Add media from the left library or scrub timeline", width / 2, height / 2 + 16);
      }

      // Active Photo Overlay (PiP) clips
      const activeOverlays = clips.filter(
        (c) =>
          c.track === "overlay" &&
          c.url &&
          playhead >= c.startTime &&
          playhead < c.startTime + c.duration
      );

      activeOverlays.forEach((ovClip) => {
        if (!ovClip.url) return;
        let ovImg = imageCacheRef.current.get(ovClip.url);
        if (!ovImg) {
          ovImg = new Image();
          ovImg.crossOrigin = "anonymous";
          ovImg.src = ovClip.url;
          ovImg.onload = () => drawFrame();
          imageCacheRef.current.set(ovClip.url, ovImg);
        }
        if (!ovImg.complete || ovImg.naturalWidth === 0) return;

        const tf = ovClip.transform ?? {
          x: 0,
          y: 0,
          scale: 0.45,
          rotation: 0,
          borderRadius: 12,
          motion: "none",
        };
        const ovProgress =
          (playhead - ovClip.startTime) / Math.max(0.1, ovClip.duration);
        const ovMotionScale =
          tf.motion === "zoom-in"
            ? 1 + ovProgress * 0.08
            : tf.motion === "zoom-out"
              ? 1.08 - ovProgress * 0.08
              : 1;

        const aspect = ovImg.naturalWidth / ovImg.naturalHeight;
        const baseW = width * tf.scale * ovMotionScale;
        const baseH = baseW / aspect;
        const cx = width / 2 + (tf.x / 100) * width;
        const cy = height / 2 + (tf.y / 100) * height;

        const ovAdj = ovClip.clipAdjustments;
        const ovFilter = [
          `brightness(${ovAdj?.brightness ?? 100}%)`,
          `contrast(${ovAdj?.contrast ?? 100}%)`,
          `saturate(${ovAdj?.saturation ?? 100}%)`,
          `blur(${ovAdj?.blur ?? 0}px)`,
          `grayscale(${ovAdj?.grayscale ?? 0}%)`,
        ].join(" ");

        ctx.save();
        ctx.translate(cx, cy);
        if (tf.rotation) ctx.rotate((tf.rotation * Math.PI) / 180);
        ctx.globalAlpha = (ovAdj?.opacity ?? 100) / 100;
        ctx.filter = ovFilter;

        if (tf.borderRadius > 0) {
          ctx.beginPath();
          ctx.roundRect(-baseW / 2, -baseH / 2, baseW, baseH, tf.borderRadius);
          ctx.clip();
        }
        ctx.drawImage(ovImg, -baseW / 2, -baseH / 2, baseW, baseH);
        ctx.restore();
      });

      // Custom Text Overlay
      if (textOverlay.enabled && textOverlay.text.trim()) {
        ctx.save();
        const scaledFont = Math.round((textOverlay.fontSize / 540) * height);
        ctx.font = `700 ${scaledFont}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        const yPos =
          textOverlay.position === "top"
            ? height * 0.14
            : textOverlay.position === "center"
              ? height * 0.5
              : height * 0.78;

        if (textOverlay.backdrop) {
          const metrics = ctx.measureText(textOverlay.text);
          const padX = 18;
          const padY = 10;
          ctx.fillStyle = "rgba(9, 12, 18, 0.72)";
          ctx.beginPath();
          ctx.roundRect(
            width / 2 - metrics.width / 2 - padX,
            yPos - scaledFont / 2 - padY,
            metrics.width + padX * 2,
            scaledFont + padY * 2,
            8
          );
          ctx.fill();
        }

        ctx.shadowColor = "rgba(0,0,0,0.75)";
        ctx.shadowBlur = 10;
        ctx.fillStyle = textOverlay.color;
        ctx.fillText(textOverlay.text, width / 2, yPos, width - 48);
        ctx.restore();
      }

      // Active Timed Subtitle
      const activeSub = clips.find(
        (c) =>
          c.track === "subtitle" &&
          playhead >= c.startTime &&
          playhead < c.startTime + c.duration &&
          (c.subtitleText || c.name)
      );

      if (activeSub) {
        const subText = (activeSub.subtitleText || activeSub.name).trim();
        ctx.save();
        const fontSize = Math.round(height * 0.044);
        ctx.font = `600 ${fontSize}px "DM Sans", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        const maxW = width * 0.84;
        const metrics = ctx.measureText(subText);
        const boxW = Math.min(maxW, metrics.width + 28);
        const boxH = fontSize + 18;
        const subY = height * 0.88;

        ctx.fillStyle = "rgba(8, 10, 15, 0.82)";
        ctx.beginPath();
        ctx.roundRect(width / 2 - boxW / 2, subY - boxH / 2, boxW, boxH, 6);
        ctx.fill();

        ctx.fillStyle = "#f8fafc";
        ctx.fillText(subText, width / 2, subY, maxW - 16);
        ctx.restore();
      }
    };

    drawFrame();
  }, [canvasRef, clips, playhead, aspectRatio, reframeMode, adjustments, bgEffect, textOverlay]);

  return (
    <section className="flex-1 min-w-0 bg-[#0b0d11] flex flex-col items-center justify-between p-4 overflow-hidden">
      {/* Aspect Ratio & Stage Header */}
      <div className="w-full flex items-center justify-between gap-4 shrink-0">
        <div className="text-xs text-slate-400 font-mono-tabular">
          Canvas · {aspectRatio}
        </div>
        <div className="flex items-center gap-1 p-0.5 bg-[#141821] border border-white/8 rounded-md">
          {(["16:9", "9:16", "1:1"] as const).map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => onChangeAspectRatio(ratio)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                aspectRatio === ratio
                  ? "bg-cyan-400 text-slate-950 font-semibold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {ratio}
            </button>
          ))}
        </div>
      </div>

      {/* Main Canvas Stage */}
      <div className="flex-1 min-h-0 w-full flex items-center justify-center py-3 overflow-hidden">
        <div
          className="relative max-h-full max-w-full flex items-center justify-center rounded-lg overflow-hidden border border-white/10 shadow-2xl bg-[#080a0f]"
          style={{
            aspectRatio:
              aspectRatio === "16:9" ? "16 / 9" : aspectRatio === "9:16" ? "9 / 16" : "1 / 1",
            height: aspectRatio === "9:16" ? "100%" : "auto",
            width: aspectRatio === "16:9" ? "min(100%, 760px)" : "auto",
          }}
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full object-contain block"
          />
        </div>
      </div>

      {/* Transport Controls */}
      <div className="w-full max-w-[760px] shrink-0 bg-[#12161f] border border-white/8 rounded-lg px-4 py-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 font-mono-tabular text-xs">
          <span className="text-slate-100 font-medium">{formatTimecode(playhead)}</span>
          <span className="text-slate-500">/</span>
          <span className="text-slate-400">{formatTimecode(totalDuration)}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSeek(0)}
            title="Jump to start"
            aria-label="Jump to start"
            className="p-2 rounded text-slate-300 hover:text-white hover:bg-white/6 transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? "Pause (Space)" : "Play (Space)"}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="w-9 h-9 rounded-full bg-cyan-400 hover:bg-cyan-300 text-slate-950 flex items-center justify-center transition-colors cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(totalDuration, playhead + 5))}
            title="Forward 5s"
            aria-label="Forward 5 seconds"
            className="p-2 rounded text-slate-300 hover:text-white hover:bg-white/6 transition-colors cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMasterMute}
            aria-label={masterMuted ? "Unmute master audio" : "Mute master audio"}
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/6 transition-colors cursor-pointer"
          >
            {masterMuted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <span className="text-xs font-mono-tabular text-slate-400 w-9 text-right">
            {masterMuted ? "0%" : `${Math.round(masterVolume * 100)}%`}
          </span>
        </div>
      </div>
    </section>
  );
}
