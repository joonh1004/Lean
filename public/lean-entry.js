// Revalidate only the Lean entry document. Vite versions JS and CSS by content.
const home = new URL(self.registration.scope);
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== home.origin ||
      (url.pathname !== home.pathname && url.pathname !== home.pathname + "index.html")) return;

  event.respondWith(fetch(request, { cache: "no-cache" }).catch(() => fetch(request)));
});
