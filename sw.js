const cache = "samvaad-v3";
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(cache)
      .then((c) =>
        c.addAll([
          "./",
          "index.html",
          "app.js",
          "words.js",
          "peer.js",
          "style.css",
          "icon.png",
          "icons.js",
          "app.webmanifest",
        ]),
      ),
  );
self.onfetch = (e) => {
  if (e.request.url.startsWith(self.registration.scope))
    e.respondWith(caches.open(cache).then(c => c.match(e.request)).then((r) => r || fetch(e.request)));
};
