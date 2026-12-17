import type {
  ClipAnimation,
  ClipAnimationPreset,
  TextAnimationPreset,
} from "../types/editor";

export const ANIMATION_PRESETS: Array<{
  id: ClipAnimationPreset;
  label: string;
  description: string;
}> = [
  { id: "none", label: "None", description: "No added intro or kinetic motion" },
  { id: "fade-in", label: "Fade In", description: "Smooth opacity dissolve reveal" },
  { id: "slide-up", label: "Slide Up", description: "Crisp upward entrance glide" },
  { id: "slide-left", label: "Slide Left", description: "Lateral swipe entrance" },
  { id: "zoom-pop", label: "Zoom Pop", description: "Energetic scale-in punch" },
  { id: "ken-burns", label: "Ken Burns", description: "Cinematic slow zoom and drift" },
  { id: "bounce-in", label: "Bounce In", description: "Elastic spring scale reveal" },
  { id: "rotate-in", label: "Rotate In", description: "Angled tilt settle entrance" },
  { id: "pulse", label: "Pulse", description: "Rhythmic breathing zoom beat" },
  { id: "glitch-flash", label: "Flash Cut", description: "High-energy exposure flash intro" },
];

export const TEXT_ANIMATIONS: Array<{ id: TextAnimationPreset; label: string }> = [
  { id: "none", label: "Static" },
  { id: "fade-up", label: "Fade Up" },
  { id: "pop-in", label: "Pop In" },
  { id: "typewriter", label: "Typewriter" },
  { id: "slide-left", label: "Slide Left" },
];

function applyEasing(
  t: number,
  easing: ClipAnimation["easing"]
): number {
  const x = Math.max(0, Math.min(1, t));
  if (easing === "snappy") {
    return 1 - Math.pow(1 - x, 4);
  }
  if (easing === "bounce") {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }
  // smooth cubic ease-out
  return 1 - Math.pow(1 - x, 3);
}

export interface ComputedClipFrame {
  scale: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  alpha: number;
  brightnessBoost: number; // percentage added to brightness
}

export function computeClipAnimationFrame(
  animation: ClipAnimation | undefined,
  elapsedSec: number,
  clipDuration: number,
  canvasWidth: number,
  canvasHeight: number
): ComputedClipFrame {
  if (!animation || animation.preset === "none") {
    return {
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      rotationDeg: 0,
      alpha: 1,
      brightnessBoost: 0,
    };
  }

  const intensity = Math.max(0.1, Math.min(1, (animation.intensity ?? 65) / 100));
  const speed = Math.max(0.5, Math.min(2, animation.speed ?? 1));
  const introDuration = Math.min(Math.max(0.35, clipDuration * 0.45), 1.1 / speed);
  const rawIntro = Math.max(0, Math.min(1, elapsedSec / introDuration));
  const eased = applyEasing(rawIntro, animation.easing ?? "smooth");
  const fullProgress = Math.max(0, Math.min(1, elapsedSec / Math.max(0.1, clipDuration)));

  switch (animation.preset) {
    case "fade-in":
      return {
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        rotationDeg: 0,
        alpha: Math.max(0.05, eased),
        brightnessBoost: 0,
      };
    case "slide-up":
      return {
        scale: 1,
        offsetX: 0,
        offsetY: (1 - eased) * canvasHeight * 0.24 * intensity,
        rotationDeg: 0,
        alpha: Math.min(1, rawIntro * 2.2),
        brightnessBoost: 0,
      };
    case "slide-left":
      return {
        scale: 1,
        offsetX: (1 - eased) * canvasWidth * 0.28 * intensity,
        offsetY: 0,
        rotationDeg: 0,
        alpha: Math.min(1, rawIntro * 2.2),
        brightnessBoost: 0,
      };
    case "zoom-pop":
      return {
        scale: 1 + (1 - eased) * (0.28 * intensity),
        offsetX: 0,
        offsetY: 0,
        rotationDeg: 0,
        alpha: Math.min(1, rawIntro * 2.6),
        brightnessBoost: 0,
      };
    case "ken-burns":
      return {
        scale: 1 + fullProgress * (0.14 * intensity),
        offsetX: (fullProgress - 0.5) * canvasWidth * 0.04 * intensity,
        offsetY: (0.5 - fullProgress) * canvasHeight * 0.03 * intensity,
        rotationDeg: 0,
        alpha: 1,
        brightnessBoost: 0,
      };
    case "bounce-in": {
      const spring = applyEasing(rawIntro, "bounce");
      return {
        scale: 0.72 + spring * 0.28,
        offsetX: 0,
        offsetY: (1 - spring) * 16 * intensity,
        rotationDeg: 0,
        alpha: Math.min(1, rawIntro * 3),
        brightnessBoost: 0,
      };
    }
    case "rotate-in":
      return {
        scale: 0.86 + eased * 0.14,
        offsetX: 0,
        offsetY: 0,
        rotationDeg: (1 - eased) * -10 * intensity,
        alpha: Math.min(1, rawIntro * 2.4),
        brightnessBoost: 0,
      };
    case "pulse": {
      const beat = Math.sin(elapsedSec * Math.PI * 2 * speed);
      return {
        scale: 1 + beat * 0.035 * intensity,
        offsetX: 0,
        offsetY: 0,
        rotationDeg: 0,
        alpha: 1,
        brightnessBoost: Math.max(0, beat) * 6 * intensity,
      };
    }
    case "glitch-flash": {
      const flashWin = rawIntro < 0.35 ? 1 - rawIntro / 0.35 : 0;
      const jitterX =
        rawIntro < 0.35
          ? Math.sin(elapsedSec * 55) * 12 * intensity * flashWin
          : 0;
      return {
        scale: 1 + flashWin * 0.08 * intensity,
        offsetX: jitterX,
        offsetY: 0,
        rotationDeg: 0,
        alpha: 1,
        brightnessBoost: flashWin * 48 * intensity,
      };
    }
    default:
      return {
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        rotationDeg: 0,
        alpha: 1,
        brightnessBoost: 0,
      };
  }
}

export function computeTextAnimationState(
  anim: TextAnimationPreset | undefined,
  text: string,
  playhead: number,
  canvasWidth: number,
  canvasHeight: number
): {
  visibleText: string;
  alpha: number;
  offsetX: number;
  offsetY: number;
  scale: number;
} {
  if (!anim || anim === "none") {
    return { visibleText: text, alpha: 1, offsetX: 0, offsetY: 0, scale: 1 };
  }

  // Loop/trigger intro smoothly within each 6-second phrase window or from 0s
  const localT = Math.min(1, Math.max(0, playhead / 0.9));
  const eased = 1 - Math.pow(1 - localT, 3);

  switch (anim) {
    case "fade-up":
      return {
        visibleText: text,
        alpha: eased,
        offsetX: 0,
        offsetY: (1 - eased) * canvasHeight * 0.06,
        scale: 1,
      };
    case "pop-in": {
      const bounce = applyEasing(localT, "bounce");
      return {
        visibleText: text,
        alpha: Math.min(1, localT * 3),
        offsetX: 0,
        offsetY: 0,
        scale: 0.72 + bounce * 0.28,
      };
    }
    case "slide-left":
      return {
        visibleText: text,
        alpha: Math.min(1, localT * 2.5),
        offsetX: (1 - eased) * canvasWidth * 0.14,
        offsetY: 0,
        scale: 1,
      };
    case "typewriter": {
      const typeProgress = Math.min(1, Math.max(0.08, playhead / 1.8));
      const charCount = Math.max(1, Math.ceil(text.length * typeProgress));
      return {
        visibleText: text.slice(0, charCount),
        alpha: 1,
        offsetX: 0,
        offsetY: 0,
        scale: 1,
      };
    }
    default:
      return { visibleText: text, alpha: 1, offsetX: 0, offsetY: 0, scale: 1 };
  }
}
