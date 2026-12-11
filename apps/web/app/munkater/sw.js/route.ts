// The service worker of the workspace (scope `/munkater/`, music merge phase 5d). Two jobs:
//  1. it shows the push of a live session and opens its link;
//  2. offline plans (D-69 AC3): on a message from the page it downloads one plan (its read-only
//     offline view, JSON, page assets, attachments) into a per-plan Cache Storage cache
//     `churchy-offline-plan:<planId>`, and serves exactly those saved URLs from it. It is NOT an app
//     shell: its fetch handler lets every other request go to the network untouched (no respondWith).
// The script is served from this path so that the default scope is the workspace; public hosts
// never register it. Keep the URL shapes in step with `lib/offline-plans/shared.ts`. The script is
// a String.raw template: no backticks and no dollar-brace inside it.
const SCRIPT = String.raw`
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

var PLAN_CACHE_PREFIX = "churchy-offline-plan:";
var VIEW_RE = /^\/munkater\/liturgia\/[^\/]+\/offline(\/data)?$/;
var FILE_RE = /^\/munkater\/offline-files\/[^\/]+\/[^\/]+$/;
var ASSET_RE = /static\/(?:chunks|css|media)\/[A-Za-z0-9_\-.\/~%]+\.(?:js|css|woff2?)/g;

function metaPath(planId) {
  return "/munkater/offline-meta/" + planId;
}

function planCaches() {
  return caches.keys().then(function (keys) {
    return keys.filter(function (k) {
      return k.indexOf(PLAN_CACHE_PREFIX) === 0;
    });
  });
}

function matchSaved(request, ignoreSearch) {
  return planCaches().then(function (names) {
    var chain = Promise.resolve(undefined);
    names.forEach(function (name) {
      chain = chain.then(function (found) {
        if (found) return found;
        return caches.open(name).then(function (cache) {
          return cache.match(request, { ignoreSearch: ignoreSearch, ignoreVary: true });
        });
      });
    });
    return chain;
  });
}

function withRange(request, response) {
  var range = request.headers.get("range");
  var m = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
  if (!m || !response || response.status !== 200) return Promise.resolve(response);
  return response.blob().then(function (blob) {
    var size = blob.size;
    var start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
    var end = m[1] === "" || m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
    }
    return new Response(blob.slice(start, end + 1), {
      status: 206,
      headers: {
        "Content-Type": blob.type || response.headers.get("content-type") || "application/octet-stream",
        "Content-Range": "bytes " + start + "-" + end + "/" + size,
        "Content-Length": String(end - start + 1),
      },
    });
  });
}

function refererPath(request) {
  try {
    return request.referrer ? new URL(request.referrer).pathname : "";
  } catch {
    return "";
  }
}

// Only saved offline-plan URLs (view, JSON, files, and the build assets of the offline view) are
// answered here; any other request returns without respondWith and goes to the network untouched.
self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  var path = url.pathname;
  var isView = VIEW_RE.test(path);
  var isFile = FILE_RE.test(path);
  var from = refererPath(request);
  var isAsset =
    path.indexOf("/_next/static/") === 0 &&
    (VIEW_RE.test(from) || (navigator.onLine === false && from.indexOf("/_next/static/") === 0));
  if (!isView && !isFile && !isAsset) return;

  if (isFile || isAsset) {
    // Saved copies never change under the same URL (files are versioned, assets are hashed).
    event.respondWith(
      matchSaved(request, isAsset)
        .then(function (hit) {
          return hit ? withRange(request, hit) : fetch(request);
        })
        .catch(function () {
          return Response.error();
        }),
    );
    return;
  }
  // The view and its JSON: the network when there is one (fresh), the saved copy when there is not.
  var network = function () {
    return fetch(request);
  };
  var saved = function () {
    return matchSaved(request, false);
  };
  event.respondWith(
    navigator.onLine === false
      ? saved().then(function (hit) {
          return hit || network();
        })
      : network().catch(function () {
          return saved().then(function (hit) {
            return hit || Response.error();
          });
        }),
  );
});

function assetPaths(html) {
  var seen = {};
  var found = html.match(ASSET_RE) || [];
  found.forEach(function (m) {
    seen["/_next/" + m] = true;
  });
  return Object.keys(seen);
}

function reply(port, message) {
  if (port) port.postMessage(message);
}

function putBuffered(cache, path, response) {
  return response.arrayBuffer().then(function (buffer) {
    return cache
      .put(path, new Response(buffer, { status: 200, headers: response.headers }))
      .then(function () {
        return buffer.byteLength;
      });
  });
}

// Downloads one plan into its own cache. The view and the JSON are required (the save fails and the
// previous copy stays when they cannot be fetched or the session is gone); a failing asset or
// attachment is reported and skipped.
function savePlan(job, port) {
  var planId = job.planId;
  var name = PLAN_CACHE_PREFIX + planId;
  var files = Array.isArray(job.files) ? job.files : [];
  var total = files.length + 2;
  var done = 0;
  var bytes = 0;
  var failed = [];
  var saved = [];
  var keep = {};
  var tick = function () {
    done += 1;
    reply(port, { type: "progress", done: done, total: total });
  };
  var required = function (cache, path) {
    return fetch(path, { credentials: "same-origin", cache: "no-store", redirect: "manual" }).then(
      function (response) {
        if (!response.ok || response.type === "opaqueredirect") throw new Error("fetch");
        return response;
      },
    );
  };
  return caches
    .open(name)
    .then(function (cache) {
      var data;
      var html;
      keep[job.viewPath] = true;
      keep[job.dataPath] = true;
      return required(cache, job.dataPath)
        .then(function (response) {
          return response.clone().json().then(function (json) {
            data = json;
            return putBuffered(cache, job.dataPath, response);
          });
        })
        .then(function (n) {
          bytes += n;
          if (!data || data.planId !== planId) throw new Error("data");
          tick();
          return required(cache, job.viewPath);
        })
        .then(function (response) {
          return response.clone().text().then(function (text) {
            html = text;
            return putBuffered(cache, job.viewPath, response);
          });
        })
        .then(function (n) {
          bytes += n;
          tick();
          var assets = assetPaths(html);
          var chain = Promise.resolve();
          assets.forEach(function (path) {
            keep[path] = true;
            chain = chain.then(function () {
              return fetch(path, { credentials: "same-origin" })
                .then(function (response) {
                  if (!response.ok) return 0;
                  return putBuffered(cache, path, response);
                })
                .then(function (size) {
                  bytes += size;
                })
                .catch(function () {});
            });
          });
          return chain;
        })
        .then(function () {
          var chain = Promise.resolve();
          files.forEach(function (file) {
            keep[file.path] = true;
            chain = chain.then(function () {
              return fetch(file.url, { credentials: "same-origin" })
                .then(function (response) {
                  if (!response.ok) throw new Error("file");
                  return response.blob().then(function (blob) {
                    var type = blob.type || response.headers.get("content-type") || "application/octet-stream";
                    return cache
                      .put(file.path, new Response(blob, { status: 200, headers: { "Content-Type": type } }))
                      .then(function () {
                        bytes += blob.size;
                        saved.push({ id: file.id, label: file.label, bytes: blob.size });
                      });
                  });
                })
                .catch(function () {
                  failed.push(file.label);
                })
                .then(tick);
            });
          });
          return chain;
        })
        .then(function () {
          var meta = {
            planId: planId,
            title: data.title,
            updatedAt: data.updatedAt,
            ownerPersonId: data.ownerPersonId,
            savedAt: new Date().toISOString(),
            bytes: bytes,
            failed: failed,
            files: saved,
          };
          keep[metaPath(planId)] = true;
          return cache
            .put(
              metaPath(planId),
              new Response(JSON.stringify(meta), { headers: { "Content-Type": "application/json" } }),
            )
            .then(function () {
              // Drop what the new copy no longer has (removed attachments, old assets).
              return cache.keys().then(function (requests) {
                return Promise.all(
                  requests.map(function (r) {
                    var p = new URL(r.url).pathname;
                    return keep[p] ? null : cache.delete(r);
                  }),
                );
              });
            })
            .then(function () {
              return meta;
            });
        });
    })
    .then(function (meta) {
      reply(port, { type: "done", meta: meta });
    })
    .catch(function () {
      reply(port, { type: "error" });
    });
}

function listPlans() {
  return planCaches().then(function (names) {
    return Promise.all(
      names.map(function (name) {
        return caches.open(name).then(function (cache) {
          return cache.match(metaPath(name.slice(PLAN_CACHE_PREFIX.length))).then(function (r) {
            return r ? r.json() : null;
          });
        });
      }),
    ).then(function (metas) {
      return metas.filter(Boolean);
    });
  });
}

// Messages from the workspace pages (same origin only; the signed-in user's own device).
self.addEventListener("message", function (event) {
  var message = event.data;
  if (!message || typeof message.type !== "string" || message.type.indexOf("offline-plan:") !== 0) return;
  var port = event.ports && event.ports[0];
  var work;
  if (message.type === "offline-plan:save" && typeof message.planId === "string") {
    work = savePlan(message, port);
  } else if (message.type === "offline-plan:remove" && typeof message.planId === "string") {
    work = caches.delete(PLAN_CACHE_PREFIX + message.planId).then(function () {
      reply(port, { type: "done" });
    });
  } else if (message.type === "offline-plan:clear") {
    // Sign-out: every saved plan goes, nothing stays on the device.
    work = planCaches()
      .then(function (names) {
        return Promise.all(names.map(function (n) { return caches.delete(n); }));
      })
      .then(function () {
        reply(port, { type: "done" });
      });
  } else if (message.type === "offline-plan:list") {
    work = listPlans().then(function (metas) {
      reply(port, { type: "done", metas: metas });
    });
  }
  if (work) event.waitUntil(work.catch(function () { reply(port, { type: "error" }); }));
});

self.addEventListener("push", (event) => {
  let data = null;
  try {
    data = event.data ? event.data.json() : null;
  } catch {
    data = null;
  }
  if (!data || typeof data.title !== "string") return;
  const url = typeof data.url === "string" && data.url.startsWith("/munkater/") ? data.url : "/munkater/";
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: typeof data.body === "string" ? data.body : "",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data && event.notification.data.url ? event.notification.data.url : "/munkater/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url.includes(url) && "focus" in client) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
`;

export function GET() {
  return new Response(SCRIPT, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Service-Worker-Allowed": "/munkater/",
      "Cache-Control": "no-store",
    },
  });
}
