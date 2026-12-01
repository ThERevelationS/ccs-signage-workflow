import { HELP_ARTICLES, ROUTE_ARTICLES, GLOSSARY } from "./articles";

export { HELP_ARTICLES, GLOSSARY };

export function articleForPath(pathname) {
  const path = String(pathname || "");
  let best = null;
  for (const [prefix, key] of ROUTE_ARTICLES) {
    if (path.startsWith(prefix) && (!best || prefix.length > best[0].length)) best = [prefix, key];
  }
  return best ? HELP_ARTICLES[best[1]] : null;
}
