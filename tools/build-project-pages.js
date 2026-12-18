// Builds one small page per project at projects/<slug>/index.html.
// Each page opens the project on the main site and gives link previews
// (WhatsApp, LinkedIn, email) the project's title, description and image.
// Run before every publish:  node tools/build-project-pages.js
// If the site moves to its own domain, change SITE below and run it again.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SITE = 'https://matheusburity.com';
const root = path.join(__dirname, '..');
const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'projects.js'), 'utf8') + '\nthis.portfolioProjects = portfolioProjects; this.projectSlug = projectSlug;', context);

const esc = text => String(text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const outDir = path.join(root, 'projects');
fs.rmSync(outDir, { recursive: true, force: true });

const seen = new Set();
for (const project of context.portfolioProjects) {
  if (project.mapOnly || project.education) continue;
  const slug = context.projectSlug(project);
  if (seen.has(slug)) continue;
  seen.add(slug);
  const target = `../../index.html#project/${slug}`;
  const url = `${SITE}/projects/${slug}/`;
  const image = project.image ? `${SITE}/${project.image}` : '';
  const page = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(project.title)} | Matheus Burity</title>
  <meta name="description" content="${esc(project.description)}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Matheus Burity">
  <meta property="og:title" content="${esc(project.title)}">
  <meta property="og:description" content="${esc(project.description)}">
  <meta property="og:url" content="${url}">
${image ? `  <meta property="og:image" content="${image}">\n  <meta property="og:image:alt" content="${esc(project.imageAlt)}">\n  <meta name="twitter:card" content="summary_large_image">\n` : ''}  <meta http-equiv="refresh" content="0; url=${target}">
  <script>location.replace(${JSON.stringify(target)});</script>
</head>
<body>
  <p><a href="${target}">Open ${esc(project.title)}</a></p>
</body>
</html>
`;
  fs.mkdirSync(path.join(outDir, slug), { recursive: true });
  fs.writeFileSync(path.join(outDir, slug, 'index.html'), page);
  console.log(`projects/${slug}/`);
}

fs.writeFileSync(path.join(outDir, 'index.html'), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Projects | Matheus Burity</title>
  <meta http-equiv="refresh" content="0; url=../index.html#grid">
</head>
<body>
  <p><a href="../index.html#grid">Open Projects</a></p>
</body>
</html>
`);

// Add a version to each script and style link (styles.css?v=1a2b3c4d), taken from the
// file's contents. When a file changes, its version changes, so browsers load the
// new file at once instead of a saved copy that can be up to 10 minutes old.
const crypto = require('crypto');
for (const page of ['index.html', 'about.html', 'contact.html']) {
  const file = path.join(root, page);
  if (!fs.existsSync(file)) continue;
  const html = fs.readFileSync(file, 'utf8').replace(/(<(?:script|link)[^>]*\s(?:src|href)=")([\w./-]+\.(?:js|css))(?:\?v=[0-9a-f]+)?(")/g, (match, start, asset, end) => {
    const assetPath = path.join(root, asset);
    if (!fs.existsSync(assetPath)) return match;
    const version = crypto.createHash('sha1').update(fs.readFileSync(assetPath)).digest('hex').slice(0, 8);
    return `${start}${asset}?v=${version}${end}`;
  });
  fs.writeFileSync(file, html);
}
