// SPDX-License-Identifier: GPL-3.0-only
import { execFile } from 'node:child_process';
import { access, readFile, readdir, statfs } from 'node:fs/promises';
import { availableParallelism, freemem, homedir, totalmem } from 'node:os';
import { dirname, isAbsolute, join, normalize } from 'node:path';
import { availableMemory } from 'node:process';

const gib = 1024 ** 3;
const diskReserveGb = 2;

// Download sizes are decimal GB as displayed by Ollama. Memory estimates are GiB.
// https://ollama.com/library/qwen3/tags
// https://ollama.com/library/gemma3/tags
export const catalog = Object.freeze([
  { slug: 'qwen3:1.7b', name: 'Qwen3 1.7B', sizeGb: 1.4, ramGb: 6, vramGb: 2.5 },
  { slug: 'qwen3:4b-instruct', name: 'Qwen3 4B Instruct', sizeGb: 2.5, ramGb: 8, vramGb: 4 },
  { slug: 'qwen3:8b', name: 'Qwen3 8B', sizeGb: 5.2, ramGb: 12, vramGb: 8 },
  { slug: 'gemma3:12b', name: 'Gemma 3 12B', sizeGb: 8.2, ramGb: 16, vramGb: 12 }
].map(model => Object.freeze(model)));

function gibibytes(bytes) {
  return Number.isFinite(bytes) && bytes >= 0 ? bytes / gib : null;
}

export function recommendModel({ ramGb, freeRamGb, vramGb, freeDiskGb, cores, unified }) {
  let memoryCandidate = false;
  let cpuCandidate = null;
  for (let index = catalog.length - 1; index >= 0; index--) {
    const model = catalog[index];
    if (ramGb < model.ramGb * 0.95) continue;
    const sizeGiB = model.sizeGb * 1e9 / gib;

    let reason;
    if (unified && ramGb * 0.75 >= model.vramGb && freeRamGb >= model.vramGb + 1.5) {
      reason = 'unified';
    } else if (vramGb >= model.vramGb * 0.95 && freeRamGb >= 1.5 + sizeGiB / 4) {
      reason = 'gpu';
    } else if (index <= 1 && cores >= (index === 1 ? 4 : 2) && freeRamGb >= sizeGiB + 1.5) {
      reason = 'cpu';
    }
    if (!reason) continue;
    memoryCandidate = true;
    if (freeDiskGb === null || freeDiskGb >= sizeGiB + diskReserveGb) {
      const choice = { recommended: model.slug, reason };
      if (reason !== 'cpu') return choice;
      cpuCandidate ??= choice;
    }
  }
  return cpuCandidate ?? { recommended: null, reason: memoryCandidate ? 'disk' : 'memory' };
}

function systemCommand(file, args) {
  return new Promise(resolve => {
    const limits = { timeout: 2000, killSignal: 'SIGKILL', maxBuffer: 4096, windowsHide: true };
    execFile(file, args, limits, (error, stdout) => {
      resolve(error ? '' : stdout);
    });
  });
}

async function isAccessible(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function localAbsolutePath(path) {
  return isAbsolute(path) && (process.platform !== 'win32' || /^[A-Z]:[/\\]/i.test(path));
}

async function modelsDirectory() {
  const configured = process.env.OLLAMA_MODELS?.trim();
  if (configured) {
    // Avoid UNC and device paths. Ollama's separately configured service path may be unknown.
    return localAbsolutePath(configured) ? normalize(configured) : null;
  }
  // https://docs.ollama.com/faq#where-are-models-stored
  const serviceHome = '/usr/share/ollama';
  const home = process.platform === 'linux' && await isAccessible(serviceHome) ? serviceHome : homedir();
  return localAbsolutePath(home) ? join(home, '.ollama', 'models') : null;
}

async function freeModelDiskGb() {
  let directory = await modelsDirectory();
  while (directory) {
    try {
      const { bavail, bsize } = await statfs(directory, { bigint: true });
      return gibibytes(Number(bavail * bsize));
    } catch (error) {
      if (error.code !== 'ENOENT') return null;
      const parent = dirname(directory);
      if (parent === directory) return null;
      directory = parent;
    }
  }
  return null;
}

export function parseNvidiaVram(output) {
  const mib = output.split(/\r?\n/).map(line => line.trim())
    .filter(line => /^\d+(?:\.\d+)?$/.test(line)).map(Number)
    .filter(value => Number.isFinite(value) && value > 0);
  return mib.length ? Math.max(...mib) / 1024 : null;
}

async function nvidiaVramGb() {
  const candidates = process.platform === 'win32'
    ? [
        [process.env.SystemRoot, 'System32', 'nvidia-smi.exe'],
        [process.env.ProgramW6432 ?? process.env.ProgramFiles, 'NVIDIA Corporation', 'NVSMI', 'nvidia-smi.exe']
      ].filter(([root]) => root && localAbsolutePath(root)).map(parts => join(...parts))
    : ['/usr/bin/nvidia-smi', '/usr/local/bin/nvidia-smi'];
  for (const file of candidates) {
    if (!await isAccessible(file)) continue;
    const output = await systemCommand(file, ['--query-gpu=memory.total', '--format=csv,noheader,nounits']);
    const vramGb = parseNvidiaVram(output);
    if (vramGb !== null) return vramGb;
  }
  return null;
}

async function linuxVramGb() {
  const drm = '/sys/class/drm';
  let cards;
  try {
    cards = (await readdir(drm)).filter(entry => /^card\d+$/.test(entry));
  } catch {
    return null;
  }
  const values = await Promise.all(cards.map(async card => {
    try {
      const memory = (await readFile(join(drm, card, 'device', 'mem_info_vram_total'), 'utf8')).trim();
      if (/^\d+$/.test(memory) && Number(memory) > 0) return gibibytes(Number(memory));
    } catch {
      // Some drivers and integrated GPUs do not expose a dedicated VRAM figure.
    }
    return null;
  }));
  return Math.max(0, ...values) || null;
}

async function graphicsInfo() {
  if (process.platform === 'darwin') {
    const unified = process.arch === 'arm64' ||
      (await systemCommand('/usr/sbin/sysctl', ['-n', 'hw.optional.arm64'])).trim() === '1';
    return { unified, vramGb: null };
  }
  if (process.platform === 'linux') {
    const values = await Promise.all([nvidiaVramGb(), linuxVramGb()]);
    return { unified: false, vramGb: Math.max(0, ...values) || null };
  }
  return { unified: false, vramGb: process.platform === 'win32' ? await nvidiaVramGb() : null };
}

export async function hardwareInfo() {
  const ramGb = gibibytes(totalmem()) || null;
  const freeRamGb = gibibytes(availableMemory() || freemem());
  const cores = availableParallelism();
  const [{ unified, vramGb }, freeDiskGb] = await Promise.all([graphicsInfo(), freeModelDiskGb()]);
  const info = { ramGb, freeRamGb, vramGb, freeDiskGb, cores, platform: process.platform, unified };
  return { ...info, ...recommendModel(info) };
}
