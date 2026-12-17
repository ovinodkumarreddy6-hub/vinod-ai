export async function postJson<TResponse>(
  url: string,
  body: unknown,
  fallbackError = "Request failed."
): Promise<TResponse> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (networkErr: unknown) {
    throw new Error(
      networkErr instanceof Error && networkErr.message
        ? `Network error: ${networkErr.message}`
        : "Unable to reach the server. Please check your connection and try again."
    );
  }

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();
  const isJsonContentType =
    contentType.includes("application/json") || contentType.includes("+json");

  let parsed: unknown = null;
  if (isJsonContentType || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      parsed = trimmed ? JSON.parse(trimmed) : {};
    } catch {
      parsed = null;
    }
  }

  if (!parsed || typeof parsed !== "object") {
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
    const serverError =
      "error" in parsed && typeof (parsed as { error?: unknown }).error === "string"
        ? (parsed as { error: string }).error
        : `${fallbackError} (HTTP ${res.status})`;
    throw new Error(serverError);
  }

  return parsed as TResponse;
}
