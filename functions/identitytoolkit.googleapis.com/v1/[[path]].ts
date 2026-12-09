interface FirebaseAuthContext {
  request: Request;
  params: Record<string, string | string[]>;
  env: { FIREBASE_API_KEY?: string };
}

export const onRequest = async ({ request, params, env }: FirebaseAuthContext): Promise<Response> => {
  const source = new URL(request.url);
  const origin = request.headers.get("Origin");
  const cors: Record<string, string> = origin === source.origin ? { "Access-Control-Allow-Origin": source.origin, Vary: "Origin" } : {};
  const endpointValue = params.path;
  const endpoint = Array.isArray(endpointValue) ? endpointValue.join("/") : String(endpointValue ?? "");

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...cors, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-Firebase-Locale" },
    });
  }
  if (request.method !== "POST" || !/^accounts:[A-Za-z]+$/.test(endpoint)) {
    return json(404, { error: { message: "No se encontró el recurso." } }, cors);
  }
  if (!env.FIREBASE_API_KEY) {
    return json(503, { error: { message: "Firebase Authentication no está configurado." } }, cors);
  }

  try {
    const target = new URL(`https://identitytoolkit.googleapis.com/v1/${endpoint}`);
    target.search = source.search;
    if (!target.searchParams.has("key")) target.searchParams.set("key", env.FIREBASE_API_KEY);
    const headers = new Headers({ "Content-Type": request.headers.get("Content-Type") ?? "application/json" });
    const locale = request.headers.get("X-Firebase-Locale");
    if (locale) headers.set("X-Firebase-Locale", locale);
    const upstream = await fetch(target, { method: "POST", headers, body: await request.arrayBuffer() });
    const responseHeaders = new Headers(cors);
    responseHeaders.set("Cache-Control", "no-store");
    responseHeaders.set("Content-Type", upstream.headers.get("Content-Type") ?? "application/json; charset=utf-8");
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return json(502, { error: { message: "Firebase Authentication no está disponible." } }, cors);
  }
};

function json(status: number, value: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...headers, "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" },
  });
}
