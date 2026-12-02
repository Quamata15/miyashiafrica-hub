// Ownership files for search engines, from the admin settings (no redeploy needed):
//   /google<code>.html  -> Google Search Console (HTML file method)
//   /BingSiteAuth.xml   -> Bing Webmaster Tools
//   /<key>.txt          -> IndexNow key (Bing, Yandex, Seznam, Naver)
import { rest } from "./_supabase.js";

export default async function handler(req, res) {
  const file = String(req.query.file || "");
  const rows = (await rest("platform_settings?key=in.(seo_google_verification,seo_bing_verification,seo_indexnow_key)&select=key,value")) ?? [];
  const v = Object.fromEntries(rows.map((r) => [r.key, typeof r.value === "string" ? r.value : ""]));
  res.setHeader("Cache-Control", "public, s-maxage=300");
  if (/^google[a-z0-9]{8,40}\.html$/.test(file) && v.seo_google_verification && file === `${v.seo_google_verification}.html`) {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(200).send(`google-site-verification: ${file}`);
  }
  if (file === "BingSiteAuth.xml" && /^[A-F0-9]{16,64}$/.test(v.seo_bing_verification || "")) {
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    return res.status(200).send(`<?xml version="1.0"?>\n<users>\n\t<user>${v.seo_bing_verification}</user>\n</users>`);
  }
  if (/^[a-zA-Z0-9-]{8,128}\.txt$/.test(file) && v.seo_indexnow_key && file === `${v.seo_indexnow_key}.txt`) {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(200).send(v.seo_indexnow_key);
  }
  res.status(404).send("Not found");
}
