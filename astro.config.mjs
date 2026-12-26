import { defineConfig } from 'astro/config';

// Use the public domain for canonical links, sitemap and robots on every build.
export default defineConfig({
  site: 'https://www.elfreader.com',
  output: 'static',
  build: { inlineStylesheets: 'never' },
  trailingSlash: 'always'
});
