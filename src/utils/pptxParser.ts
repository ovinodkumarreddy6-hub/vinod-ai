import JSZip from "jszip";

export interface ExtractedSlideImage {
  name: string;
  mimeType: string;
  base64: string;
  previewUrl: string;
  slideNumber: number;
}

export interface ExtractedPptxResult {
  textContent: string;
  slideCount: number;
  images: ExtractedSlideImage[];
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractTextFromSlideXml(xml: string): string {
  const paragraphs: string[] = [];
  const pMatches = xml.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g);
  if (pMatches) {
    for (const pXml of pMatches) {
      const runs = Array.from(pXml.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g))
        .map((m) => decodeXmlEntities(m[1]))
        .join("");
      const cleaned = runs.replace(/\s+/g, " ").trim();
      if (cleaned) paragraphs.push(cleaned);
    }
  }
  if (paragraphs.length === 0) {
    const rawRuns = Array.from(xml.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g))
      .map((m) => decodeXmlEntities(m[1]).trim())
      .filter(Boolean);
    return rawRuns.join(" ");
  }
  return paragraphs.join("\n");
}

function guessImageMime(filename: string): string | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  return null;
}

export async function compressImageBlobToJpegBase64(
  blob: Blob,
  maxDim = 1400,
  quality = 0.84
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  const previewUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image"));
      el.src = previewUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 600) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas context unavailable");
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    const commaIdx = dataUrl.indexOf(",");
    return {
      base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
      mimeType: "image/jpeg",
      previewUrl,
    };
  } catch {
    // Fallback to raw base64 if browser cannot canvas-render image
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        const idx = res.indexOf(",");
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error("Failed to read image"));
      reader.readAsDataURL(blob);
    });
    return {
      base64,
      mimeType: blob.type || "image/png",
      previewUrl,
    };
  }
}

export async function extractPptxSlides(file: File): Promise<ExtractedPptxResult> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return numA - numB;
    });

  if (slideEntries.length === 0) {
    throw new Error(`No slides were found inside "${file.name}".`);
  }

  const sections: string[] = [];
  const extractedImages: ExtractedSlideImage[] = [];

  for (const slidePath of slideEntries.slice(0, 35)) {
    const slideNum = Number(slidePath.match(/slide(\d+)\.xml/i)?.[1] || 0);
    const slideXml = await zip.files[slidePath].async("string");
    const slideText = extractTextFromSlideXml(slideXml);

    // Look up speaker notes and images via slide relationships
    const relsPath = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
    let notesText = "";
    const slideImages: string[] = [];

    if (zip.files[relsPath]) {
      const relsXml = await zip.files[relsPath].async("string");
      const targets = Array.from(relsXml.matchAll(/Target="([^"]+)"/g)).map((m) => m[1]);
      for (const rawTarget of targets) {
        const normalized = rawTarget.replace(/^(\.\.\/)+/, "ppt/").replace(/^\/+/, "");
        if (/notesSlides\/notesSlide\d+\.xml$/i.test(normalized) && zip.files[normalized]) {
          const notesXml = await zip.files[normalized].async("string");
          const parsedNotes = extractTextFromSlideXml(notesXml).trim();
          if (parsedNotes) notesText = parsedNotes;
        } else if (/media\//i.test(normalized) && zip.files[normalized]) {
          const mime = guessImageMime(normalized);
          if (mime && extractedImages.length < 10) {
            slideImages.push(normalized);
            try {
              const rawBlob = await zip.files[normalized].async("blob");
              const blob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: mime });
              // Only send meaningful diagram/slide images (> 2 KB, skip tiny bullets/icons)
              if (blob.size > 2048) {
                const compressed = await compressImageBlobToJpegBase64(blob, 1280, 0.82);
                extractedImages.push({
                  name: `${file.name} (Slide ${slideNum} diagram)`,
                  mimeType: compressed.mimeType,
                  base64: compressed.base64,
                  previewUrl: compressed.previewUrl,
                  slideNumber: slideNum,
                });
              }
            } catch {
              // Skip unreadable media asset cleanly
            }
          }
        }
      }
    }

    const parts: string[] = [`=== SLIDE ${slideNum} ===`];
    parts.push(slideText ? slideText : "(Visual / diagram slide with minimal text)");
    if (notesText) {
      parts.push(`Speaker Notes: ${notesText}`);
    }
    if (slideImages.length > 0) {
      parts.push(
        `Embedded Diagrams/Images: ${slideImages.map((p) => p.split("/").pop()).join(", ")}`
      );
    }
    sections.push(parts.join("\n"));
  }

  return {
    textContent: sections.join("\n\n"),
    slideCount: slideEntries.length,
    images: extractedImages,
  };
}

export async function extractLegacyPptText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Extract UTF-16LE readable text runs common in legacy .ppt OLE streams
  const utf16Runs: string[] = [];
  let current = "";
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if (
      (code >= 32 && code <= 126) ||
      code === 10 ||
      code === 13 ||
      (code >= 0x00a0 && code <= 0x024f)
    ) {
      current += String.fromCharCode(code);
    } else {
      if (current.trim().length >= 5) {
        utf16Runs.push(current.trim());
      }
      current = "";
    }
  }
  if (current.trim().length >= 5) utf16Runs.push(current.trim());

  // Also collect ASCII runs if UTF-16 yielded very little
  const asciiRuns: string[] = [];
  if (utf16Runs.join(" ").length < 80) {
    let ascii = "";
    for (let i = 0; i < bytes.length; i += 1) {
      const b = bytes[i];
      if ((b >= 32 && b <= 126) || b === 10 || b === 13) {
        ascii += String.fromCharCode(b);
      } else {
        if (ascii.trim().length >= 6 && !/^(Root Entry|PowerPoint Document|Current User)/i.test(ascii.trim())) {
          asciiRuns.push(ascii.trim());
        }
        ascii = "";
      }
    }
  }

  const combined = Array.from(new Set([...utf16Runs, ...asciiRuns]))
    .filter((line) => !/^(_?PID|SummaryInformation|Microsoft|Times New Roman|Arial|Calibri|Slide\d+$)/i.test(line))
    .join("\n")
    .slice(0, 32000);

  if (combined.trim().length < 20) {
    throw new Error(
      `Could not extract readable slide text from legacy binary "${file.name}". Please save it as .pptx or .pdf and upload again.`
    );
  }
  return combined;
}
