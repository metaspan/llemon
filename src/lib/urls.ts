/** Site constants for GitHub Pages base path `/sparkladder/`. */
export const SITE_ORIGIN = "https://metaspan.github.io";
export const SITE_BASE = "/sparkladder/";
export const SITE_URL = `${SITE_ORIGIN}${SITE_BASE}`;

export function absUrl(path = ""): string {
  const clean = path.replace(/^\//, "");
  return `${SITE_URL}${clean}`;
}

export function cardUrl(name: string): string {
  return absUrl(`cards/${name}.png`);
}

export function recipeUrl(slug: string): string {
  return absUrl(`recipes/${slug}/`);
}
