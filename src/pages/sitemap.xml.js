import { guides } from '../data/guides.js';
import { pages } from '../data/pages.js';
export function GET({ site }) {
  const urls = site ? ['/', '/faq/', ...[...guides, ...pages].map(g => '/'+g.slug+'/')] : [];
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
    urls.map(route=>'<url><loc>'+new URL(route,site).href+'</loc></url>').join('\n')+'</urlset>',{headers:{'Content-Type':'application/xml'}});
}
