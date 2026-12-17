import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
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

const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    })
  : null;

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.post("/api/ai/explain-slides", async (req, res) => {
    try {
      const {
        files,
        detailLevel = "concise",
        tone = "clear and educational",
      } = req.body ?? {};

      if (!Array.isArray(files) || files.length === 0) {
        res.status(400).json({ error: "Please upload at least one PDF, image, or text file." });
        return;
      }

      const contentBlocks: Array<
        | { type: "text"; text: string }
        | { type: "image"; mime_type: string; data: string }
        | { type: "document"; mime_type: string; data: string }
      > = [];

      for (const file of files.slice(0, 12)) {
        const mime = String(file?.mimeType || "");
        const name = String(file?.name || "uploaded-file");
        if (mime === "application/pdf" && typeof file?.base64 === "string" && file.base64) {
          contentBlocks.push({
            type: "document",
            mime_type: "application/pdf",
            data: file.base64,
          });
        } else if (
          mime.startsWith("image/") &&
          typeof file?.base64 === "string" &&
          file.base64
        ) {
          contentBlocks.push({
            type: "image",
            mime_type: mime,
            data: file.base64,
          });
        } else if (typeof file?.textContent === "string" && file.textContent.trim()) {
          contentBlocks.push({
            type: "text",
            text: `File "${name}":\n${file.textContent.slice(0, 24000)}`,
          });
        }
      }

      if (contentBlocks.length === 0) {
        res.status(400).json({
          error: "Unsupported or empty file content. Upload PDF, PNG/JPG slide images, or TXT/MD files.",
        });
        return;
      }

      const depthPrompt =
        detailLevel === "detailed"
          ? "Provide thorough, clear spoken narration (45-70 words per slide) explaining every key concept and takeaway."
          : "Provide concise, punchy spoken narration (20-35 words per slide) summarizing the core takeaway.";

      contentBlocks.push({
        type: "text",
        text: `Analyze the uploaded presentation/document and explain it slide by slide (or section by section if it is a continuous document).
Tone: ${String(tone)}.
${depthPrompt}
Return each slide in sequential order with a short slideTitle, 2-4 concise keyPoints, natural spoken narration ready for text-to-speech voiceover (no brackets or stage cues), and estimated durationSeconds (between 4 and 20).`,
      });

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: contentBlocks,
        system_instruction:
          "You are an expert presentation coach and educator. Break uploaded documents or slide images into a clear, sequential slide-by-slide explanation.",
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
                    keyPoints: {
                      type: "array",
                      items: { type: "string" },
                    },
                    narration: { type: "string" },
                    durationSeconds: { type: "number" },
                  },
                  required: [
                    "slideNumber",
                    "slideTitle",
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

      const parsed = JSON.parse(raw) as {
        deckTitle?: string;
        slides?: Array<{
          slideNumber: number;
          slideTitle: string;
          keyPoints: string[];
          narration: string;
          durationSeconds: number;
        }>;
      };

      res.json({
        deckTitle: parsed.deckTitle || "Slide Walkthrough",
        slides: Array.isArray(parsed.slides) ? parsed.slides : [],
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to explain uploaded files slide by slide.";
      const statusCode = message.includes("GEMINI_API_KEY") ? 500 : 502;
      res.status(statusCode).json({ error: message });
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

      const contentBlocks: Array<
        | { type: "text"; text: string }
        | { type: "image"; mime_type: string; data: string }
        | { type: "document"; mime_type: string; data: string }
      > = [];

      for (const file of files.slice(0, 12)) {
        const mime = String(file?.mimeType || "");
        const name = String(file?.name || "uploaded-file");
        if (mime === "application/pdf" && typeof file?.base64 === "string" && file.base64) {
          contentBlocks.push({
            type: "document",
            mime_type: "application/pdf",
            data: file.base64,
          });
        } else if (
          mime.startsWith("image/") &&
          typeof file?.base64 === "string" &&
          file.base64
        ) {
          contentBlocks.push({
            type: "image",
            mime_type: mime,
            data: file.base64,
          });
        } else if (typeof file?.textContent === "string" && file.textContent.trim()) {
          contentBlocks.push({
            type: "text",
            text: `File "${name}":\n${file.textContent.slice(0, 24000)}`,
          });
        }
      }

      if (contentBlocks.length === 0) {
        res.status(400).json({
          error: "Unsupported or empty file content. Upload PDF, PNG/JPG images, or TXT/MD files.",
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
      const interaction = await ai.interactions.create({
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

      const parsed = JSON.parse(raw) as {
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
      };

      res.json({
        summaryTitle: parsed.summaryTitle || "Task Action Plan",
        overview: parsed.overview || "",
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to explain tasks from uploaded files.";
      const statusCode = message.includes("GEMINI_API_KEY") ? 500 : 502;
      res.status(statusCode).json({ error: message });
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
      const interaction = await ai.interactions.create({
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
      const interaction = await ai.interactions.create({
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
      const parsed = JSON.parse(raw) as {
        captions?: Array<{ text: string; duration: number }>;
      };
      res.json({ captions: parsed.captions ?? [] });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to generate AI subtitles.";
      const statusCode = message.includes("GEMINI_API_KEY") ? 500 : 502;
      res.status(statusCode).json({ error: message });
    }
  });

  app.post("/api/ai/enhance", async (req, res) => {
    try {
      const { prompt = "Cinematic storytelling", currentTitle = "" } = req.body ?? {};
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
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
      res.json(JSON.parse(raw));
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to generate AI color & title preset.";
      const statusCode = message.includes("GEMINI_API_KEY") ? 500 : 502;
      res.status(statusCode).json({ error: message });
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
      const interaction = await ai.interactions.create({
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

      res.json(JSON.parse(raw));
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to generate AI animations.";
      const statusCode = message.includes("GEMINI_API_KEY") ? 500 : 502;
      res.status(statusCode).json({ error: message });
    }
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
