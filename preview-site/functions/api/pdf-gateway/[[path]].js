const UPSTREAM_ORIGIN = "https://mibibliotecadigital-pdf-gateway.testeosintensos.workers.dev";
const ROUTE_PREFIX = "/api/pdf-gateway";

export async function onRequest({ request }) {
  const incoming = new URL(request.url);
  if (!incoming.pathname.startsWith(ROUTE_PREFIX + "/")) {
    return new Response("Not found", { status: 404 });
  }

  const upstream = new URL(UPSTREAM_ORIGIN);
  upstream.pathname = incoming.pathname.slice(ROUTE_PREFIX.length) || "/";
  upstream.search = incoming.search;

  // The browser calls this Pages Function on the same origin. The private gateway
  // validates the forwarded Supabase bearer token; it does not need a browser Origin.
  const initial = new Request(upstream.toString(), request);
  const headers = new Headers(initial.headers);
  headers.delete("Origin");
  headers.delete("Host");

  try {
    return await fetch(new Request(initial, { headers, redirect: "manual" }));
  } catch (error) {
    console.error("PDF gateway proxy failed:", error);
    return new Response("PDF gateway unavailable", {
      status: 502,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  }
}
