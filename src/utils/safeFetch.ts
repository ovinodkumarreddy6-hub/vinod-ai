function extractErrorMessage(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== "object") return null;
  const obj = parsed as Record<string, unknown>;
  for (const key of ["error", "message", "detail"]) {
    if (typeof obj[key] === "string" && obj[key].trim()) {
      return obj[key].trim();
    }
  }
  return null;
}

export async function postJson<TResponse>(
  url: string,
  body: unknown,
  fallbackError = "Request failed."
): Promise<TResponse> {
  const payload = JSON.stringify(body);
  let res: Response | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: payload,
      });
    } catch (networkErr: unknown) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }
      throw new Error(
        networkErr instanceof Error && networkErr.message
          ? `Network error: ${networkErr.message}`
          : "Unable to reach the server. Please check your connection and try again."
      );
    }

    // Retry once if the server/proxy briefly returns 404 or 502/503 during startup/restart
    if ((res.status === 404 || res.status === 502 || res.status === 503) && attempt === 0) {
      await new Promise((r) => setTimeout(r, 1000));
      continue;
    }
    break;
  }

  if (!res) {
    throw new Error(fallbackError);
  }

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();
  const isJsonContentType =
    contentType.includes("application/json") || contentType.includes("+json");

  let parsed: unknown = null;
  if (trimmed && (isJsonContentType || trimmed.startsWith("{") || trimmed.startsWith("["))) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = null;
    }
  }

  if (!parsed || typeof parsed !== "object") {
    if (res.status === 404) {
      throw new Error(
        `API route "${url}" was not found (HTTP 404). Refresh the page or make sure the full-stack server is running.`
      );
    }
    if (res.status === 413) {
      throw new Error(
        "The uploaded files are too large for the server limit. Try fewer slides or a smaller PDF/PPT."
      );
    }
    if (res.status === 502 || res.status === 504 || res.status === 500) {
      throw new Error(
        "The server timed out or returned a non-JSON error page while processing the request. Try uploading fewer slides or a smaller file."
      );
    }
    const plainPreview = trimmed
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 140);
    throw new Error(
      plainPreview
        ? `Server returned an invalid non-JSON response (HTTP ${res.status}): ${plainPreview}`
        : `${fallbackError} (HTTP ${res.status})`
    );
  }

  if (!res.ok) {
    const serverError = extractErrorMessage(parsed);
    if (res.status === 404 && !serverError) {
      throw new Error(
        `API route "${url}" returned HTTP 404. Please refresh the app or verify the server is active.`
      );
    }
    throw new Error(serverError || `${fallbackError} (HTTP ${res.status})`);
  }

  return parsed as TResponse;
}
