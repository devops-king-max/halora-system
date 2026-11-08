import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const script = fileURLToPath(new URL('./start-mobile.ps1', import.meta.url));
const windowsRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
const powershell = join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
if (process.platform !== 'win32' || !existsSync(powershell)) {
  throw new Error('Lệnh rebuild này dùng trên Windows có PowerShell và Docker Desktop.');
}
const args = process.argv.slice(2);
if (args.length && !(args.length === 1 && args[0] === '-CheckOnly')) {
  throw new Error('Dùng pnpm docker:rebuild; lệnh tự chọn IP và luôn build đủ API, hai web và app.');
}
const child = spawn(powershell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Build', ...args], {
  cwd: root,
  stdio: 'inherit',
  windowsHide: true,
});
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
