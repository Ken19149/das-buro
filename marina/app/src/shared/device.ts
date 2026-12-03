/** "Chrome på Android" from a user agent: enough to recognise your device. */
export function describeDevice(ua: string | null, lang: "da" | "en") {
  const on = lang === "da" ? "på" : "on";
  if (!ua) return lang === "da" ? "Ukendt enhed" : "Unknown device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Chrome\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : lang === "da"
                ? "En browser"
                : "A browser";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : null;
  return os ? `${browser} ${on} ${os}` : browser;
}
