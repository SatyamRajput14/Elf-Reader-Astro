# Elf Reader · Astro

## Run locally

Use Node.js 24 and npm. Open a terminal in this folder. After extracting the ZIP, run **npm ci** once. Run **npm run dev** and open the local address it prints. Use the same browser, hostname and port to return to your saved library.

The public homepage introduces the reader. My Library opens #home and the reader uses #read/ links. The Elf Reader logo in the library returns to the public homepage.

## Where to edit

| File or folder | What it controls |
| --- | --- |
| src/pages/index.astro | Home route and PDF book reader |
| src/pages/[feature].astro | Generates five feature routes and four information pages |
| src/data/pages.js | Public contact address, page titles, privacy policy and terms |
| src/components/Info.astro and public/css/info.css | About Us, Contact Us and policy layouts |
| src/pages/404.astro, src/pages/500.astro and src/components/ErrorPage.astro | Branded error pages with inline styles |
| src/pages/faq.astro and src/components/FAQ.astro | FAQ route and expandable answers |
| src/data/faq.js | Six topics, question IDs, answers, and related links |
| public/css/faq.css and public/js/faq.js | FAQ layout, search, filters and question links |
| src/layouts/Site.astro | Page structure, metadata, icons, links and shared assets |
| src/components | HTML templates for Header, Library, Reader and Guide |
| src/data/guides.js | Feature page URLs, titles, copy and instructions |
| src/styles/style.css | Original layout, animations and responsive controls |
| src/styles/appearance.css | Themes, fonts and colors |
| src/styles/guides.css | Feature pages and below-fold links |
| src/scripts/guide.js | Interactive preview, gestures and highlight color demo |
| src/components/Preview.astro | Illustrated spreads and device preview |
| public/sample/lake.webp | Optimized illustration for the book preview |
| src/scripts/reader.js | PDF viewing, gestures, themes, highlights and navigation |
| src/scripts/scan.js | On-demand English OCR |
| src/scripts/storage.js | Local library and saved highlights |
| src/scripts/icons.js | Toolbar icons |
| public/icons and public/sample | Elf artwork and sample book |
| public/vendor | PDF.js, font assets, Tesseract, English model and license notices |
| src/pages/robots.txt.js and sitemap.xml.js | Search crawler files |
| dist | Generated output. Edit the sources above and rebuild. |

## Publishing

The canonical origin is https://www.elfreader.com in astro.config.mjs. Run npm run build and publish the contents of dist at the domain root. Verify the eleven URLs in sitemap.xml and the sitemap link in robots.txt.

## Contact and policies

The Contact Us page uses email links to hello@elfreader.com. Set up and test the inbox separately before launch. There is no contact form server. Review the policies for your actual hosting, email provider, operator details and local requirements before publishing. Update the revision date in src/components/Info.astro when the wording changes.

## Error pages

The static build includes dist/404.html and dist/500.html. Both stay out of the sitemap and request no indexing. Check a missing URL on your host for a real 404 response. Opening /500.html directly only previews the design. On a static host, configure the host to serve the contents of 500.html for HTTP 500 responses while retaining that status and the original URL. A redirect would make Try again reload the error screen. For a Cloudflare domain with [Custom Error Rules](https://developers.cloudflare.com/rules/custom-errors/), match status 500 for page requests and use the generated 500.html as the response, leaving API and asset responses alone. No live rule is installed by this build.

## Storage and offline use

PDFs and highlights are stored in browser storage for the current origin. Private windows, different origins and the older standalone HTML do not share that storage. Keep your original PDFs. Preserve the old Folio.html and browser data to access earlier highlights. The standalone file is the option for fully offline use. The web build fetches local site assets as needed and does not upload personal PDFs.
