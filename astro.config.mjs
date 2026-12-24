import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://metaspan.github.io",
  base: "/llemon/",
  trailingSlash: "always",
  build: {
    format: "directory",
  },
});
