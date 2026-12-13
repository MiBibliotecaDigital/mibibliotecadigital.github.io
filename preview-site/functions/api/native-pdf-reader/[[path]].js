const UPSTREAM_ORIGIN = "https://mibibliotecadigital-pdf-native-reader.testeosintensos.workers.dev";
const ROUTE_PREFIX = "/api/native-pdf-reader";

export async function onRequest({ request }) {
  const incoming = new URL(request.url);
  if (!incoming.pathname.startsWith(ROUTE_PREFIX + "/")) {
    return new Response("Not found", { status: 404 });
  }

  const upstream = new URL(UPSTREAM_ORIGIN);
  upstream.pathname = incoming.pathname.slice(ROUTE_PREFIX.length) || "/";
  upstream.search = incoming.search;

  // Keep Authorization, Range and conditional headers intact, but do not forward
  // the preview site's browser Origin. The native reader validates its ticket/JWT.
  const initial = new Request(upstream.toString(), request);
  const headers = new Headers(initial.headers);
  headers.delete("Origin");
  headers.delete("Host");

  try {
    return await fetch(new Request(initial, { headers, redirect: "manual" }));
  } catch (error) {
    console.error("Native PDF reader proxy failed:", error);
    return new Response("Native PDF reader unavailable", {
      status: 502,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  }
}
