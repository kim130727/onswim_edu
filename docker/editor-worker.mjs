export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") {
      return Response.redirect(new URL("/editor-konva/", url), 302);
    }

    // The VPC service supplies the actual destination. Keep the public hostname
    // so Django validates the same host and origin seen by the browser.
    url.protocol = "http:";
    const originRequest = new Request(url, request);
    originRequest.headers.set("X-Forwarded-Proto", "https");
    return env.EDITOR_ORIGIN.fetch(originRequest, { redirect: "manual" });
  },
};
