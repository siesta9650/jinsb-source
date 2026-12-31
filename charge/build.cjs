// Run with Node 22 and sharp 0.35.5. Only our package and the feed description change.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const at = file => path.join(__dirname, file);

async function compileGif() {
  const input = sharp(at('mygo-charge.gif'), { animated: true });
  const { pages, delay } = await input.metadata();
  assert.equal(pages, 70);
  assert.equal(delay.length, pages);
  assert(delay.every(ms => ms === 40));
  const { data, info } = await input.ensureAlpha().resize(540).raw()
    .toBuffer({ resolveWithObject: true });
  const { width, pageHeight, channels } = info;
  assert.equal(channels, 4);
  assert.equal(pageHeight, 378);
  // Remove identical transparent padding above and below. Preserve the logo's center.
  const padding = 57;
  const height = pageHeight - 2 * padding;
  const stride = width * channels;
  const png = [], order = [], seen = new Map();
  for (let i = 0; i < pages; i++) {
    const start = i * pageHeight * stride;
    const end = start + pageHeight * stride;
    for (let j = 3; j < padding * stride; j += channels) {
      assert(!data[start + j] && !data[end - padding * stride + j], 'non-empty padding');
    }
    const frame = data.subarray(start + padding * stride, end - padding * stride);
    const key = createHash('sha256').update(frame).digest('hex');
    if (!seen.has(key)) {
      const buf = await sharp(frame, { raw: { width, height, channels } })
        .png({ palette: true, colours: 48, dither: 0, effort: 4, compressionLevel: 9 }).toBuffer();
      seen.set(key, png.length);
      png.push(buf.toString('base64'));
    }
    order.push(seen.get(key));
  }
  return { width, height, seconds: delay.reduce((a, b) => a + b, 0) / 1000, order, png };
}

async function build() {
  const file = at('../source.json');
  const feed = JSON.parse(fs.readFileSync(file, 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(at('package.json'), 'utf8'));
  const code = fs.readFileSync(at('tweak.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(code.split('__MYGO_CLIP__').length, 2);
  const clip = await compileGif();
  pkg.script = code.replace('__MYGO_CLIP__', JSON.stringify(clip));
  new (require('node:vm').Script)(pkg.script);
  const i = feed.packages.findIndex(p => p.id === pkg.id);
  if (i === -1) feed.packages.push(pkg);
  else feed.packages[i] = pkg;
  feed.description = 'MyGO!!!!! × Ave Mujica 像素時鐘與 MyGO!!!!! 充電動畫';
  const json = JSON.stringify(feed, null, 2) + '\n';
  fs.writeFileSync(file, json, 'utf8');
  console.log({ frames: clip.order.length, images: clip.png.length, time: clip.seconds,
    feedBytes: Buffer.byteLength(json), packages: feed.packages.map(p => p.id) });
}
build().catch(e => { console.error(e); process.exitCode = 1; });
