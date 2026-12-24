import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://metaspan.github.io",
  base: "/sparkladder/",
  trailingSlash: "always",
  build: {
    format: "directory",
  },
});
