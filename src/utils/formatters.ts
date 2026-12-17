import type { TimelineClip } from "../types/editor";

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function formatFullTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const frames = Math.floor((clamped % 1) * 30);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}:${String(frames).padStart(2, "0")}`;
}

export function formatSRTTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.floor((clamped % 1) * 1000);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function generateSRTContent(clips: TimelineClip[]): string {
  const subtitles = clips
    .filter((c) => c.track === "subtitle" && (c.subtitleText || c.name))
    .sort((a, b) => a.startTime - b.startTime);

  if (subtitles.length === 0) {
    return "1\n00:00:00,000 --> 00:00:03,000\nNo subtitle clips on timeline.\n";
  }

  return subtitles
    .map((clip, idx) => {
      const start = formatSRTTime(clip.startTime);
      const end = formatSRTTime(clip.startTime + clip.duration);
      const text = (clip.subtitleText || clip.name).trim();
      return `${idx + 1}\n${start} --> ${end}\n${text}\n`;
    })
    .join("\n");
}

export function generateScriptTXTContent(
  projectTitle: string,
  scriptText: string,
  clips: TimelineClip[]
): string {
  const subtitles = clips
    .filter((c) => c.track === "subtitle")
    .sort((a, b) => a.startTime - b.startTime);

  const lines: string[] = [
    `PROJECT: ${projectTitle}`,
    `EXPORTED: ${new Date().toISOString()}`,
    "",
    "--- VOICEOVER / NARRATION SCRIPT ---",
    scriptText.trim() || "(No script text entered)",
    "",
    "--- TIMED CAPTIONS ---",
  ];

  if (subtitles.length === 0) {
    lines.push("(No subtitle clips on timeline)");
  } else {
    subtitles.forEach((c) => {
      lines.push(
        `[${formatTimecode(c.startTime)} -> ${formatTimecode(c.startTime + c.duration)}] ${c.subtitleText || c.name}`
      );
    });
  }

  return lines.join("\n") + "\n";
}

export function estimateFileSizeMB(
  durationSec: number,
  format: "mp4" | "webm" | "srt" | "txt",
  resolution: "720p" | "1080p" | "4k",
  fps: 24 | 30 | 60,
  qualityPct: number
): string {
  if (format === "srt" || format === "txt") {
    return "< 0.05 MB";
  }
  const safeDur = Math.max(1, durationSec);
  const resMultiplier = resolution === "4k" ? 3.2 : resolution === "1080p" ? 1.4 : 0.75;
  const fpsMultiplier = fps === 60 ? 1.45 : fps === 30 ? 1.0 : 0.85;
  const bitrateMbps = (2 + (qualityPct / 100) * 14) * resMultiplier * fpsMultiplier;
  const mb = (bitrateMbps * safeDur) / 8;
  return `${mb.toFixed(1)} MB`;
}

export function uid(prefix = "clip"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}
