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
  app.use(express.json({ limit: "2mb" }));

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
