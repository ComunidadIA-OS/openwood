const fs = require('fs');
const path = require('path');

const exePath = path.resolve(__dirname, '..', 'build', 'OpenWood.exe');

if (!fs.existsSync(exePath)) {
  console.error('No existe', exePath);
  process.exit(1);
}

const buf = fs.readFileSync(exePath);

if (buf.readUInt16LE(0) !== 0x5a4d) {
  console.error('No es un PE válido (sin firma MZ)');
  process.exit(1);
}

const peOffset = buf.readUInt32LE(0x3c);
if (buf.readUInt32LE(peOffset) !== 0x00004550) {
  console.error('No es un PE válido (sin firma PE\\0\\0)');
  process.exit(1);
}

const optHeaderOffset = peOffset + 24;
const subsystemOffset = optHeaderOffset + 68;

const current = buf.readUInt16LE(subsystemOffset);
const SUBSYSTEM_GUI = 2;
const SUBSYSTEM_CONSOLE = 3;

if (current === SUBSYSTEM_GUI) {
  console.log('Ya está en modo GUI (sin consola).');
  process.exit(0);
}

if (current !== SUBSYSTEM_CONSOLE) {
  console.warn('Subsystem actual inesperado:', current, '— se cambia igualmente a GUI.');
}

buf.writeUInt16LE(SUBSYSTEM_GUI, subsystemOffset);
fs.writeFileSync(exePath, buf);
console.log('Cambiado subsystem: CONSOLE -> WINDOWS GUI');
console.log('La ventana negra ya no aparecerá al ejecutar OpenWood.exe');
