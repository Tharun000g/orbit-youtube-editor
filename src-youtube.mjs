// Never forward a pasted URL or its query parameters to the downloader.
export function youtubeId(value) {
  if (typeof value !== "string" || value.length > 4096) return null;
  let url;
  const text = value.trim();
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : "https://" + text);
  } catch {
    return null;
  }
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname.replace(/\/$/, "");
  let id;
  if (host === "youtu.be") id = path.slice(1);
  else if (
    [
      "youtube.com",
      "m.youtube.com",
      "music.youtube.com",
      "youtube-nocookie.com",
    ].includes(host)
  ) {
    id =
      path === "/watch"
        ? url.searchParams.get("v")
        : path.match(/^\/(?:embed|shorts|live)\/([^/]+)$/)?.[1];
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
