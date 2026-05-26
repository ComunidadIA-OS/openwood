const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const exePath = path.join(root, 'build', 'OpenWood.exe');
const icoPath = path.join(root, 'assets', 'icon.ico');

async function main() {
  const { rcedit } = await import('rcedit');
  if (!fs.existsSync(exePath)) {
    console.error('No existe', exePath, '— ejecuta antes npm run build:exe');
    process.exit(1);
  }
  if (!fs.existsSync(icoPath)) {
    console.error('No existe', icoPath, '— ejecuta antes node scripts/gen-icons.js');
    process.exit(1);
  }
  await rcedit(exePath, {
    icon: icoPath,
    'version-string': {
      ProductName: 'OpenWood',
      FileDescription: 'OpenWood',
      CompanyName: 'OpenWood',
      LegalCopyright: '© OpenWood',
      OriginalFilename: 'OpenWood.exe',
    },
    'product-version': '1.0.0',
    'file-version': '1.0.0',
  });
  console.log('Icono embebido en', exePath);
}

main().catch((e) => { console.error(e); process.exit(1); });
