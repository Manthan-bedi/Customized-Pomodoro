
const CACHE_NAME = "customized-pomodoro-v5";

const APP_FILES = [
    "./",
    "./index.html",
    "./style.css",
    "./app.js",
    "./manifest.json",
    "./icons/icon-192.png",
    "./icons/icon-512.png"
];


self.addEventListener("install", function(event) {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(function(cache) {
                return cache.addAll(
                    APP_FILES.map(function(file) {
                        return new Request(file, {
                            cache: "reload"
                        });
                    })
                );
            })
            .then(function() {
                return self.skipWaiting();
            })
    );
});


self.addEventListener("activate", function(event) {
    event.waitUntil(
        caches.keys()
            .then(function(cacheNames) {
                return Promise.all(
                    cacheNames.map(function(cacheName) {
                        if (
                            cacheName.startsWith(
                                "customized-pomodoro-"
                            ) &&
                            cacheName !== CACHE_NAME
                        ) {
                            return caches.delete(cacheName);
                        }
                    })
                );
            })
            .then(function() {
                return self.clients.claim();
            })
    );
});


self.addEventListener("fetch", function(event) {
    const request = event.request;

    if (request.method !== "GET") {
        return;
    }

    if (
        new URL(request.url).origin !==
        self.location.origin ||
        !request.url.startsWith(self.registration.scope)
    ) {
        return;
    }

    event.respondWith(
        caches.open(CACHE_NAME)
            .then(async function(cache) {

                if (request.mode === "navigate") {
                    const homePage = await cache.match(
                        "./index.html"
                    );

                    if (homePage) {
                        return homePage;
                    }
                }

                const cachedResponse =
                    await cache.match(request);

                if (cachedResponse) {
                    return cachedResponse;
                }

                try {
                    const response = await fetch(request);

                    if (response.ok) {
                        await cache.put(
                            request,
                            response.clone()
                        );
                    }

                    return response;

                } catch (error) {
                    return new Response(
                        "Resource unavailable offline.",
                        {
                            status: 503,
                            headers: {
                                "Content-Type": "text/plain"
                            }
                        }
                    );
                }
            })
    );
});
