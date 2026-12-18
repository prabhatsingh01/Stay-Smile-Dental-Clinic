// Runs the API (port 5000) and the Vite dev server (port 5173) together. Ctrl+C stops both.
import { spawn } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (name, dir) => {
  const child = spawn(npm, ['run', 'dev'], { cwd: new URL(`../${dir}/`, import.meta.url), shell: process.platform === 'win32' });
  const tag = (line) => line && console.log(`[${name}] ${line}`);
  child.stdout.on('data', (d) => d.toString().split(/\r?\n/).forEach(tag));
  child.stderr.on('data', (d) => d.toString().split(/\r?\n/).forEach(tag));
  child.on('exit', (code) => {
    console.log(`[${name}] exited (${code})`);
    process.exit(code ?? 0);
  });
  return child;
};

const children = [run('api', 'server'), run('web', 'client')];
const stop = () => children.forEach((c) => c.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
