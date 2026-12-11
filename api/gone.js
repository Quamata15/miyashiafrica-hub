// Plain 404 for robots and scanners probing the admin console (see vercel.json): the path does not reveal itself.
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.status(404).send("Not found");
}
