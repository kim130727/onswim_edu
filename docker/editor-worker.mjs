export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") {
      return Response.redirect(new URL("/editor-konva/", url), 302);
    }

    const origin = new URL(env.EDITOR_ORIGIN_URL);
    origin.pathname = url.pathname;
    origin.search = url.search;
    const originRequest = new Request(origin, request);
    originRequest.headers.delete("Host");
    originRequest.headers.set("X-Forwarded-Host", url.host);
    originRequest.headers.set("X-Forwarded-Proto", "https");
    return fetch(originRequest, { redirect: "manual" });
  },
};
