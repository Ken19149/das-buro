import { type App } from "@wasp.sh/spec";

export const head: App["head"] = [
  "<link rel='icon' href='/favicon.ico' sizes='32x32' />",
  "<link rel='icon' type='image/png' href='/icon-192.png' sizes='192x192' />",
  "<link rel='apple-touch-icon' href='/apple-touch-icon.png' />",
  "<meta name='description' content='Book kran hos Holbæk Marina.' />",
  // Hidden from search engines unless built with ALLOW_SEARCH_ENGINES=true.
  ...(process.env.ALLOW_SEARCH_ENGINES === "true"
    ? []
    : ["<meta name='robots' content='noindex' />"]),
];
