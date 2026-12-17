import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in the server environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

let primaryCooldownUntil = 0;

async function createInteractionWithRetry(
  ai: GoogleGenAI,
  params: {
    model: string;
    input: unknown;
    system_instruction?: string;
    generation_config?: Record<string, unknown>;
    response_format?: Record<string, unknown>;
    store?: boolean;
  }
): Promise<{ output_text?: string }> {
  const callModel = async (targetParams: typeof params) =>
    (await ai.interactions.create(
      targetParams as unknown as Parameters<GoogleGenAI["interactions"]["create"]>[0]
    )) as { output_text?: string };

  const fallbackModel = "gemini-3.5-flash-lite";
  const shouldSkipPrimary =
    params.model !== fallbackModel && Date.now() < primaryCooldownUntil;

  if (shouldSkipPrimary) {
    const fallbackParams = { ...params, model: fallbackModel };
    delete fallbackParams.generation_config;
    return await callModel(fallbackParams);
  }

  try {
    // Guard against slow SDK internal 429/503 backoff hanging past proxy timeouts
    return await Promise.race([
      callModel(params),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error("PRIMARY_MODEL_TIMEOUT")), 12000)
      ),
    ]);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const isQuotaOrUnavailable =
      msg.includes("429") ||
      msg.includes("Rate limit") ||
      msg.includes("RESOURCE_EXHAUSTED") ||
      msg.includes("503") ||
      msg.includes("high demand") ||
      msg.includes("UNAVAILABLE") ||
      msg.includes("404") ||
      msg.includes("NOT_FOUND") ||
      msg.includes("PRIMARY_MODEL_TIMEOUT");

    if (isQuotaOrUnavailable && params.model !== fallbackModel) {
      primaryCooldownUntil = Date.now() + (msg.includes("429") ? 10 * 60 * 1000 : 2 * 60 * 1000);
      const fallbackParams = { ...params, model: fallbackModel };
      delete fallbackParams.generation_config;
      return await callModel(fallbackParams);
    }

    throw err;
  }
}

function safeParseAiJson<T>(raw: string): T {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(unfenced) as T;
  } catch {
    const firstBrace = unfenced.indexOf("{");
    const lastBrace = unfenced.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(unfenced.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error("The AI model returned an invalid JSON structure. Please try again.");
  }
}

function mapGeminiError(err: unknown, fallback: string): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : fallback;
  if (rawMessage.includes("GEMINI_API_KEY")) {
    return { status: 500, message: rawMessage };
  }
  if (rawMessage.includes("API_KEY_INVALID") || rawMessage.includes("PERMISSION_DENIED")) {
    return {
      status: 403,
      message: "Gemini API key is invalid or lacks permission. Please verify it in Settings > Secrets.",
    };
  }
  if (rawMessage.includes("RESOURCE_EXHAUSTED") || rawMessage.includes("429")) {
    return {
      status: 429,
      message: "AI request quota temporarily reached. Please wait a moment and try again.",
    };
  }
  return { status: 502, message: rawMessage || fallback };
}

function decodeXmlText(xml: string): string {
  const paragraphs = xml.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g) ?? [];
  const lines = paragraphs
    .map((p) =>
      Array.from(p.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g))
        .map((m) =>
          m[1]
            .replace(/&amp;/g, "&")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
        )
        .join("")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean);
  return lines.join("\n");
}

type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; mime_type: string; data: string }
  | { type: "document"; mime_type: string; data: string };

async function buildContentBlocksFromUploadedFiles(files: unknown[]): Promise<ContentBlock[]> {
  const contentBlocks: ContentBlock[] = [];

  for (const rawFile of files.slice(0, 20)) {
    const file = rawFile as Record<string, unknown>;
    const mime = String(file?.mimeType || "").toLowerCase();
    const name = String(file?.name || "uploaded-file");
    const lowerName = name.toLowerCase();
    const base64 = typeof file?.base64 === "string" ? file.base64 : "";
    const textContent = typeof file?.textContent === "string" ? file.textContent : "";

    if ((mime === "application/pdf" || lowerName.endsWith(".pdf")) && base64) {
      contentBlocks.push({
        type: "document",
        mime_type: "application/pdf",
        data: base64,
      });
    } else if (mime.startsWith("image/") && base64) {
      contentBlocks.push({
        type: "image",
        mime_type: mime,
        data: base64,
      });
    } else if (
      (lowerName.endsWith(".pptx") ||
        mime.includes("officedocument.presentationml.presentation")) &&
      base64
    ) {
      // Server-side fallback if raw .pptx base64 is uploaded directly
      try {
        const zip = await JSZip.loadAsync(Buffer.from(base64, "base64"));
        const slideEntries = Object.keys(zip.files)
          .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
          .sort((a, b) => {
            const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
            const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
            return na - nb;
          });
        const slideTexts: string[] = [];
        for (const entry of slideEntries.slice(0, 35)) {
          const num = Number(entry.match(/slide(\d+)\.xml/i)?.[1] || 0);
          const xml = await zip.files[entry].async("string");
          const txt = decodeXmlText(xml);
          slideTexts.push(`=== SLIDE ${num} ===\n${txt || "(Visual / diagram slide)"}`);
        }
        if (slideTexts.length > 0) {
          contentBlocks.push({
            type: "text",
            text: `Presentation "${name}":\n${slideTexts.join("\n\n").slice(0, 48000)}`,
          });
        }
      } catch {
        // Ignore malformed zip; textContent may still exist
      }
    } else if (textContent.trim()) {
      contentBlocks.push({
        type: "text",
        text: `File "${name}":\n${textContent.slice(0, 48000)}`,
      });
    }
  }

  return contentBlocks;
}

const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    })
  : null;

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "30mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post("/api/ai/explain-slides", async (req, res) => {
    try {
      const {
        files,
        detailLevel = "detailed",
        tone = "clear and educational",
        pacing = "standard",
      } = req.body ?? {};

      if (!Array.isArray(files) || files.length === 0) {
        res
          .status(400)
          .json({ error: "Please upload at least one PDF, PPT/PPTX, image, or text file." });
        return;
      }

      const contentBlocks = await buildContentBlocksFromUploadedFiles(files);

      if (contentBlocks.length === 0) {
        res.status(400).json({
          error:
            "Unsupported or empty file content. Upload PDF, PPTX/PPT, PNG/JPG slide images, or TXT/MD files.",
        });
        return;
      }

      const isShortPacing = pacing === "short";
      const depthPrompt = isShortPacing
        ? "Short Explainer Video Pacing: Keep each slide's spoken narration ultra-crisp and punchy (12-22 words per slide, ~4-6 seconds speaking time) so slides change smoothly and quickly like an AI explainer short video, while still providing a clear 2-3 sentence written explanation and diagramExplanation."
        : detailLevel === "detailed"
          ? "Provide a thorough, clear explanation (3-5 sentences) in simple English plus a natural spoken narration script (40-65 words per slide) covering every key concept, formula, circuit, or diagram."
          : "Provide a clear, easy-to-follow explanation (2-3 sentences) in simple English plus concise spoken narration (20-35 words per slide) summarizing the slide and any diagram.";

      contentBlocks.push({
        type: "text",
        text: `Read the uploaded presentation (PDF, PPT/PPTX slides, images, or notes) and analyze EVERY slide/page individually in sequential order (1, 2, 3, ...). Do not skip slides or combine multiple slides into one item.
Tone: ${String(tone)}.
Language & Clarity: Simple, clear English that a student or non-specialist can easily understand.
Visuals & Technical Content: Carefully inspect any diagrams, circuit schematics, block diagrams, flowcharts, charts, graphs, equations, tables, and technical terms on each slide. Explain how the parts connect or work together in diagramExplanation. If a slide has no diagram/image/chart, set diagramExplanation to "No diagram on this slide."
${depthPrompt}
Return structured JSON with:
- deckTitle: short 3-6 word title
- slides: array with one entry per slide containing slideNumber, slideTitle, explanation, diagramExplanation, keyPoints (2-4 concise bullet points), narration (clean spoken voiceover script without stage cues or brackets), and durationSeconds (${isShortPacing ? "between 3.5 and 7" : "between 5 and 22"}).`,
      });

      const ai = getGeminiClient();
      const interaction = await createInteractionWithRetry(ai, {
        model: "gemini-4-hydrogen",
        input: contentBlocks,
        system_instruction:
          "You are an expert educator and technical presentation explainer. Break every slide of uploaded PDFs, PowerPoint decks, or slide images into crystal-clear simple English explanations, including thorough analysis of diagrams, images, circuits, and technical content. Always output valid JSON matching the requested schema.",
        generation_config: {
          thinking_level: "medium",
        },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              deckTitle: { type: "string", description: "Short 3-6 word title for the presentation." },
              slides: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    slideNumber: { type: "integer" },
                    slideTitle: { type: "string" },
                    explanation: {
                      type: "string",
                      description: "Detailed explanation of the slide content in simple English.",
                    },
                    diagramExplanation: {
                      type: "string",
                      description:
                        "Explanation of diagrams, circuits, images, charts, or technical visuals on this slide.",
                    },
                    keyPoints: {
                      type: "array",
                      items: { type: "string" },
                    },
                    narration: {
                      type: "string",
                      description: "Natural spoken narration script ready for voiceover.",
                    },
                    durationSeconds: { type: "number" },
                  },
                  required: [
                    "slideNumber",
                    "slideTitle",
                    "explanation",
                    "diagramExplanation",
                    "keyPoints",
                    "narration",
                    "durationSeconds",
                  ],
                },
              },
            },
            required: ["deckTitle", "slides"],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: "Empty response from slide explanation model." });
        return;
      }

      const parsed = safeParseAiJson<{
        deckTitle?: string;
        slides?: Array<{
          slideNumber?: number;
          slideTitle?: string;
          explanation?: string;
          diagramExplanation?: string;
          keyPoints?: string[];
          narration?: string;
          durationSeconds?: number;
        }>;
      }>(raw);

      const normalizedSlides = (Array.isArray(parsed.slides) ? parsed.slides : []).map(
        (slide, idx) => ({
          slideNumber: Number(slide?.slideNumber) || idx + 1,
          slideTitle: String(slide?.slideTitle || `Slide ${idx + 1}`),
          explanation: String(slide?.explanation || slide?.narration || ""),
          diagramExplanation: String(slide?.diagramExplanation || "No diagram on this slide."),
          keyPoints: Array.isArray(slide?.keyPoints)
            ? slide.keyPoints.map((p) => String(p)).filter(Boolean)
            : [],
          narration: String(slide?.narration || slide?.explanation || ""),
          durationSeconds: Math.max(4, Math.min(30, Number(slide?.durationSeconds) || 8)),
        })
      );

      res.json({
        deckTitle: String(parsed.deckTitle || "Slide Walkthrough"),
        slides: normalizedSlides,
      });
    } catch (err: unknown) {
      const { status, message } = mapGeminiError(
        err,
        "Failed to explain uploaded files slide by slide."
      );
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/explain-tasks", async (req, res) => {
    try {
      const {
        files,
        detailLevel = "concise",
        language = "English",
      } = req.body ?? {};

      if (!Array.isArray(files) || files.length === 0) {
        res.status(400).json({ error: "Please upload at least one PDF, image, or text file." });
        return;
      }

      const contentBlocks = await buildContentBlocksFromUploadedFiles(files);

      if (contentBlocks.length === 0) {
        res.status(400).json({
          error:
            "Unsupported or empty file content. Upload PDF, PPTX/PPT, PNG/JPG images, or TXT/MD files.",
        });
        return;
      }

      const depthPrompt =
        detailLevel === "detailed"
          ? "For each task, provide a clear thorough explanation of what needs to be done and why, 3-4 concrete sub-steps, and a 40-65 word spoken narration."
          : "For each task, provide a concise explanation, 2-3 clear action sub-steps, and a 20-35 word spoken narration.";

      contentBlocks.push({
        type: "text",
        text: `Analyze the uploaded file(s) and extract every task, action item, requirement, or deliverable.
Explain all text, task titles, sub-steps, explanations, and spoken narration in ${String(language)}.
${depthPrompt}
Return tasks in logical execution order with priority ("High", "Medium", or "Low"), short estimatedEffort (e.g. "30 mins", "2 hours", "Day 1"), clear action steps, a plain-language explanation, natural spoken narration ready for voiceover (no brackets or stage cues), and durationSeconds (between 4 and 20).`,
      });

      const ai = getGeminiClient();
      const interaction = await createInteractionWithRetry(ai, {
        model: "gemini-4-hydrogen",
        input: contentBlocks,
        system_instruction:
          "You are a practical project lead and technical coach. Extract tasks from uploaded files and explain each task clearly so anyone can execute it.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              summaryTitle: { type: "string", description: "Short 3-6 word title for this task list." },
              overview: { type: "string", description: "1-2 sentence overview of the overall goal." },
              tasks: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    taskNumber: { type: "integer" },
                    taskTitle: { type: "string" },
                    priority: { type: "string", enum: ["High", "Medium", "Low"] },
                    estimatedEffort: { type: "string" },
                    steps: {
                      type: "array",
                      items: { type: "string" },
                    },
                    explanation: { type: "string" },
                    narration: { type: "string" },
                    durationSeconds: { type: "number" },
                  },
                  required: [
                    "taskNumber",
                    "taskTitle",
                    "priority",
                    "estimatedEffort",
                    "steps",
                    "explanation",
                    "narration",
                    "durationSeconds",
                  ],
                },
              },
            },
            required: ["summaryTitle", "overview", "tasks"],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: "Empty response from task explanation model." });
        return;
      }

      const parsed = safeParseAiJson<{
        summaryTitle?: string;
        overview?: string;
        tasks?: Array<{
          taskNumber: number;
          taskTitle: string;
          priority: "High" | "Medium" | "Low";
          estimatedEffort: string;
          steps: string[];
          explanation: string;
          narration: string;
          durationSeconds: number;
        }>;
      }>(raw);

      res.json({
        summaryTitle: parsed.summaryTitle || "Task Action Plan",
        overview: parsed.overview || "",
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      });
    } catch (err: unknown) {
      const { status, message } = mapGeminiError(
        err,
        "Failed to explain tasks from uploaded files."
      );
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/tts", async (req, res) => {
    try {
      const {
        text,
        voice = "Kore",
        language = "en-US",
        style = "Clear, natural narrator",
      } = req.body ?? {};

      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Please enter text to convert to voice." });
        return;
      }

      const client =
        audioAi ??
        (() => {
          const apiKey = process.env.GEMINI_API_KEY;
          if (!apiKey) {
            throw new Error("GEMINI_API_KEY is not configured in the server environment.");
          }
          return new GoogleGenAI({
            apiKey,
            apiVersion: "v1beta",
            httpOptions: { headers: { "User-Agent": "aistudio-build" } },
          });
        })();

      const allowedVoices = ["Puck", "Charon", "Kore", "Fenrir", "Zephyr"];
      const safeVoice = allowedVoices.includes(String(voice)) ? String(voice) : "Kore";

      const interaction = await client.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: text.trim().slice(0, 3000),
            annotations: [
              {
                type: "speech_metadata",
                style: String(style),
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language: String(language),
              voice: safeVoice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "No audio returned from the voice synthesis model." });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to synthesize voice audio.";
      const statusCode = message.includes("GEMINI_API_KEY") ? 500 : 502;
      res.status(statusCode).json({ error: message });
    }
  });

  app.post("/api/ai/script", async (req, res) => {
    try {
      const { topic, tone = "engaging", durationSeconds = 30 } = req.body ?? {};
      if (typeof topic !== "string" || !topic.trim()) {
        res.status(400).json({ error: "Please provide a topic prompt for the script." });
        return;
      }

      const safeDuration = Math.min(180, Math.max(10, Number(durationSeconds) || 30));
      const targetWords = Math.round((safeDuration / 60) * 145);

      const ai = getGeminiClient();
      const interaction = await createInteractionWithRetry(ai, {
        model: "gemini-4-hydrogen",
        input: `Write a spoken video voiceover script about: "${topic.trim()}".
Tone: ${String(tone)}.
Target speaking duration: ~${safeDuration} seconds (approximately ${targetWords} words).
Write natural, conversational spoken sentences ready for text-to-speech synthesis. Do not include stage directions, camera cues, timestamps, brackets, or speaker labels—only the exact spoken narration lines separated cleanly into short punchy sentences.`,
        system_instruction:
          "You are a concise video scriptwriter. Output clean JSON with a short title and the exact spoken narration script ready for voiceover.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string", description: "Short 3-6 word video title." },
              script: {
                type: "string",
                description: "Clean spoken narration text without stage directions or brackets.",
              },
            },
            required: ["title", "script"],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: "Empty response received from the script generation model." });
        return;
      }

      let parsed: { title?: string; script?: string };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { title: topic.trim().slice(0, 48), script: rawText };
      }

      res.json({
        title: parsed.title || topic.trim().slice(0, 48),
        script: parsed.script || "",
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to generate script from Gemini API.";
      const statusCode = message.includes("GEMINI_API_KEY") ? 500 : 502;
      res.status(statusCode).json({ error: message });
    }
  });

  app.post("/api/ai/subtitles", async (req, res) => {
    try {
      const { text, maxWordsPerLine = 6 } = req.body ?? {};
      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Please provide narration text to subtitle." });
        return;
      }

      const ai = getGeminiClient();
      const interaction = await createInteractionWithRetry(ai, {
        model: "gemini-4-hydrogen",
        input: `Split the following narration into short, natural video subtitle captions (at most ${Math.max(3, Math.min(12, Number(maxWordsPerLine) || 6))} words per caption) and estimate natural speaking duration in seconds for each caption:
"${text.trim()}"`,
        system_instruction:
          "You are a professional video captioning editor. Break narration at natural breath and phrase boundaries without altering the words.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              captions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    duration: { type: "number" },
                  },
                  required: ["text", "duration"],
                },
              },
            },
            required: ["captions"],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: "Empty response from AI subtitle generator." });
        return;
      }
      const parsed = safeParseAiJson<{
        captions?: Array<{ text: string; duration: number }>;
      }>(raw);
      res.json({ captions: parsed.captions ?? [] });
    } catch (err: unknown) {
      const { status, message } = mapGeminiError(err, "Failed to generate AI subtitles.");
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/enhance", async (req, res) => {
    try {
      const { prompt = "Cinematic storytelling", currentTitle = "" } = req.body ?? {};
      const ai = getGeminiClient();
      const interaction = await createInteractionWithRetry(ai, {
        model: "gemini-4-hydrogen",
        input: `Recommend a cohesive video color grade and a short punchy on-screen hook title for this video context:
Context / Script: "${String(prompt).slice(0, 600)}"
Project Title: "${String(currentTitle).slice(0, 80)}"`,
        system_instruction:
          "You are a senior film colorist and creative director. Return numeric color adjustment values within safe ranges (brightness 80-130, contrast 90-140, saturation 60-140, blur 0-2, grayscale 0-100) and a crisp 2-5 word on-screen hook title.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              lookName: { type: "string" },
              hookTitle: { type: "string" },
              hookColor: { type: "string" },
              brightness: { type: "number" },
              contrast: { type: "number" },
              saturation: { type: "number" },
              grayscale: { type: "number" },
            },
            required: [
              "lookName",
              "hookTitle",
              "hookColor",
              "brightness",
              "contrast",
              "saturation",
              "grayscale",
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: "Empty response from AI look generator." });
        return;
      }
      res.json(safeParseAiJson<Record<string, unknown>>(raw));
    } catch (err: unknown) {
      const { status, message } = mapGeminiError(
        err,
        "Failed to generate AI color & title preset."
      );
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/animate", async (req, res) => {
    try {
      const {
        prompt = "Dynamic cinematic storytelling",
        energy = "balanced",
        clips = [],
        textOverlayText = "",
      } = req.body ?? {};

      if (!Array.isArray(clips) || clips.length === 0) {
        res.status(400).json({ error: "Add at least one video or photo clip to animate." });
        return;
      }

      const safeClips = clips.slice(0, 30).map((c) => ({
        id: String(c?.id || ""),
        name: String(c?.name || "Clip"),
        track: String(c?.track || "video"),
        clipKind: String(c?.clipKind || "image"),
        duration: Number(c?.duration || 4),
      }));

      const ai = getGeminiClient();
      const interaction = await createInteractionWithRetry(ai, {
        model: "gemini-4-hydrogen",
        input: `Choreograph motion animations for these timeline clips and title overlay.
Creative Prompt: "${String(prompt).slice(0, 500)}"
Motion Energy: ${String(energy)} (subtle = gentle 30-55 intensity, balanced = 55-75 intensity, dynamic = 75-95 intensity)
Title Overlay Text: "${String(textOverlayText).slice(0, 120)}"
Visual Clips:
${JSON.stringify(safeClips, null, 2)}

Choose varied, cohesive animations per clip from allowed presets:
- "fade-in", "slide-up", "slide-left", "zoom-pop", "ken-burns", "bounce-in", "rotate-in", "pulse", "glitch-flash"
Choose easing from: "smooth", "snappy", "bounce"
Choose speed between 0.6 and 1.8 and intensity between 25 and 100.
Also pick textAnimation from: "none", "fade-up", "pop-in", "typewriter", "slide-left".`,
        system_instruction:
          "You are an expert motion designer and video editor. Return structured JSON assigning tailored per-clip motion presets that create visual rhythm without feeling repetitive.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              planName: { type: "string" },
              summary: { type: "string" },
              textAnimation: {
                type: "string",
                enum: ["none", "fade-up", "pop-in", "typewriter", "slide-left"],
              },
              clipAnimations: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    clipId: { type: "string" },
                    preset: {
                      type: "string",
                      enum: [
                        "fade-in",
                        "slide-up",
                        "slide-left",
                        "zoom-pop",
                        "ken-burns",
                        "bounce-in",
                        "rotate-in",
                        "pulse",
                        "glitch-flash",
                      ],
                    },
                    intensity: { type: "number" },
                    speed: { type: "number" },
                    easing: { type: "string", enum: ["smooth", "snappy", "bounce"] },
                    reason: { type: "string" },
                  },
                  required: ["clipId", "preset", "intensity", "speed", "easing", "reason"],
                },
              },
            },
            required: ["planName", "summary", "textAnimation", "clipAnimations"],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: "Empty response from AI animation director." });
        return;
      }

      res.json(safeParseAiJson<Record<string, unknown>>(raw));
    } catch (err: unknown) {
      const { status, message } = mapGeminiError(err, "Failed to generate AI animations.");
      res.status(status).json({ error: message });
    }
  });

  // Always return JSON for unknown /api routes (never fall through to Vite HTML)
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  // Global Express JSON error handler (catches 413 Payload Too Large, invalid JSON syntax, etc.)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const errObj = err as { status?: number; statusCode?: number; type?: string; message?: string };
    const status = errObj?.status || errObj?.statusCode || 500;
    let message = errObj?.message || "Unexpected server error.";
    if (errObj?.type === "entity.too.large" || status === 413) {
      message = "Uploaded file payload is too large. Please upload files under 20 MB.";
    } else if (errObj?.type === "entity.parse.failed" || err instanceof SyntaxError) {
      message = "Malformed JSON request body.";
    }
    if (req.originalUrl.startsWith("/api") || req.path.startsWith("/api")) {
      res.status(status).json({ error: message });
      return;
    }
    res.status(status).json({ error: message });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("/{*splat}", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Editx server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Server failed to start:", err);
  process.exit(1);
});
