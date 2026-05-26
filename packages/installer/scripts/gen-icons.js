const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const svgPath = path.join(root, 'assets', 'logo.svg');
const outDir = path.join(root, 'assets');
const publicDir = path.join(root, 'public');

const sizes = [16, 24, 32, 48, 64, 128, 256];

async function main() {
  const { default: pngToIco } = await import('png-to-ico');
  if (!fs.existsSync(svgPath)) {
    console.error('No existe', svgPath);
    process.exit(1);
  }
  const svg = fs.readFileSync(svgPath);

  const pngBuffers = [];
  for (const size of sizes) {
    const buf = await sharp(svg)
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    pngBuffers.push(buf);
    fs.writeFileSync(path.join(outDir, `logo-${size}.png`), buf);
  }

  const ico = await pngToIco(pngBuffers);
  fs.writeFileSync(path.join(outDir, 'icon.ico'), ico);
  fs.writeFileSync(path.join(publicDir, 'favicon.ico'), ico);
  console.log('Generado:');
  console.log('  assets/icon.ico');
  console.log('  public/favicon.ico');
  console.log('  assets/logo-*.png (sizes:', sizes.join(', '), ')');
}

main().catch((e) => { console.error(e); process.exit(1); });
