interface FirebaseDatabaseContext {
  request: Request;
  params: Record<string, string | string[]>;
}

const databaseUrl = "https://laliga-brains-default-rtdb.europe-west1.firebasedatabase.app";
const databaseHeaders = ["accept", "content-type", "if-match", "if-none-match", "x-firebase-etag", "x-firebase-range"];

export const onRequest = async ({ request }: FirebaseDatabaseContext): Promise<Response> => {
  const source = new URL(request.url);
  const requestOrigin = source.origin;
  const origin = request.headers.get("Origin");
  const cors: Record<string, string> = origin === requestOrigin ? { "Access-Control-Allow-Origin": requestOrigin, Vary: "Origin" } : {};

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Accept, Content-Type, If-Match, If-None-Match, X-Firebase-ETag, X-Firebase-Range",
      },
    });
  }

  if (!["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
    return json(405, { error: "Método no permitido." }, cors);
  }

  const remainder = source.pathname.slice("/firebase/database".length) || "/.json";
  const target = new URL(remainder, databaseUrl);
  if (target.origin !== new URL(databaseUrl).origin || !target.pathname.endsWith(".json")) {
    return json(404, { error: "No se encontró el recurso." }, cors);
  }
  target.search = source.search;

  try {
    const headers = new Headers();
    for (const name of databaseHeaders) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      cache: "no-store",
      ...(body ? { body } : {}),
    });
    const responseHeaders = new Headers(cors);
    responseHeaders.set("Cache-Control", "no-store");
    responseHeaders.set("Content-Type", upstream.headers.get("Content-Type") ?? "application/json; charset=utf-8");
    const etag = upstream.headers.get("etag") ?? upstream.headers.get("x-firebase-etag");
    if (etag) {
      responseHeaders.set("ETag", etag);
      responseHeaders.set("X-Firebase-ETag", etag);
    }
    responseHeaders.set("Access-Control-Expose-Headers", "ETag, X-Firebase-ETag, X-Firebase-Range");
    const range = upstream.headers.get("x-firebase-range");
    if (range) responseHeaders.set("X-Firebase-Range", range);
    const responseBody = request.method === "HEAD" || upstream.status === 204 || upstream.status === 304 ? null : upstream.body;
    return new Response(responseBody, { status: upstream.status, headers: responseHeaders });
  } catch {
    return json(502, { error: "Firebase Realtime Database no está disponible." }, cors);
  }
};

function json(status: number, value: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...headers, "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" },
  });
}
