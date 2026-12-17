import type { SlideExplanation, TaskExplanation } from "../types/editor";

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function renderSlideCardDataUrl(
  slide: SlideExplanation,
  deckTitle: string
): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  // Deep studio slate backdrop with subtle radial light
  ctx.fillStyle = "#0b0e14";
  ctx.fillRect(0, 0, 1280, 720);

  const grad = ctx.createRadialGradient(1040, 140, 40, 1040, 140, 620);
  grad.addColorStop(0, "rgba(34, 211, 238, 0.14)");
  grad.addColorStop(1, "rgba(11, 14, 20, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);

  // Subtle hairline frame
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, 1184, 624);

  // Top kicker metadata
  ctx.fillStyle = "#22d3ee";
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(
    `SLIDE ${String(slide.slideNumber).padStart(2, "0")}  ·  ${deckTitle.toUpperCase().slice(0, 42)}`,
    96,
    118
  );

  // Slide headline
  ctx.fillStyle = "#f8fafc";
  ctx.font = '700 46px "Plus Jakarta Sans", sans-serif';
  const titleLines = wrapLines(ctx, slide.slideTitle, 1060).slice(0, 2);
  let y = 192;
  for (const line of titleLines) {
    ctx.fillText(line, 96, y);
    y += 58;
  }

  // Divider line
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fillRect(96, y + 10, 1088, 1);
  y += 64;

  // Bullet key points or concise explanation
  const points =
    slide.keyPoints.length > 0
      ? slide.keyPoints.slice(0, 4)
      : slide.explanation
        ? [slide.explanation]
        : [];
  ctx.font = '400 28px "DM Sans", sans-serif';
  for (const pt of points) {
    ctx.fillStyle = "#22d3ee";
    ctx.fillRect(96, y - 13, 8, 8);
    ctx.fillStyle = "#cbd5e1";
    const ptLines = wrapLines(ctx, pt, 1040).slice(0, 2);
    for (const l of ptLines) {
      ctx.fillText(l, 126, y);
      y += 40;
    }
    y += 14;
  }

  return new Promise<string>((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(URL.createObjectURL(blob));
        else resolve(canvas.toDataURL("image/png"));
      },
      "image/png",
      0.92
    );
  });
}

export async function renderTaskCardDataUrl(
  task: TaskExplanation,
  summaryTitle: string
): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#0b0e14";
  ctx.fillRect(0, 0, 1280, 720);

  const grad = ctx.createRadialGradient(220, 140, 40, 220, 140, 640);
  grad.addColorStop(0, "rgba(251, 191, 36, 0.12)");
  grad.addColorStop(1, "rgba(11, 14, 20, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, 1184, 624);

  const priorityColor =
    task.priority === "High"
      ? "#fb7185"
      : task.priority === "Medium"
        ? "#fbbf24"
        : "#22d3ee";

  ctx.fillStyle = priorityColor;
  ctx.font = '600 21px "JetBrains Mono", monospace';
  ctx.fillText(
    `TASK ${String(task.taskNumber).padStart(2, "0")}  ·  ${task.priority.toUpperCase()} PRIORITY  ·  ${task.estimatedEffort.toUpperCase()}`,
    96,
    114
  );

  ctx.fillStyle = "#64748b";
  ctx.font = '500 20px "DM Sans", sans-serif';
  ctx.fillText(summaryTitle.slice(0, 48), 96, 150);

  ctx.fillStyle = "#f8fafc";
  ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
  const titleLines = wrapLines(ctx, task.taskTitle, 1080).slice(0, 2);
  let y = 216;
  for (const line of titleLines) {
    ctx.fillText(line, 96, y);
    y += 54;
  }

  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fillRect(96, y + 6, 1088, 1);
  y += 54;

  // Plain-language explanation summary
  ctx.fillStyle = "#94a3b8";
  ctx.font = '400 24px "DM Sans", sans-serif';
  const expLines = wrapLines(ctx, task.explanation, 1080).slice(0, 2);
  for (const line of expLines) {
    ctx.fillText(line, 96, y);
    y += 34;
  }
  y += 22;

  // Action steps
  ctx.font = '500 26px "DM Sans", sans-serif';
  task.steps.slice(0, 4).forEach((step, idx) => {
    ctx.fillStyle = "#22d3ee";
    ctx.fillText(`0${idx + 1}`, 96, y);
    ctx.fillStyle = "#e2e8f0";
    const stepLines = wrapLines(ctx, step, 1020).slice(0, 1);
    ctx.fillText(stepLines[0] || step, 148, y);
    y += 46;
  });

  return new Promise<string>((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(URL.createObjectURL(blob));
        else resolve(canvas.toDataURL("image/png"));
      },
      "image/png",
      0.92
    );
  });
}
