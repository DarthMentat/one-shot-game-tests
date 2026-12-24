// Shared by the browser tests: launches the installed Chrome (or the one in $CHROME) on the GPU.
import { chromium } from 'playwright-core'; import { mkdirSync } from 'fs'; import { join, resolve } from 'path'; import { pathToFileURL } from 'url';
const root = join(import.meta.dirname, '..'), shots = join(root, 'shots');
export const launch = (extra = []) => chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true, args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist', ...extra] });
export const url = file => pathToFileURL(file ? resolve(file) : join(root, 'index.html')).href;
export const shot = name => { mkdirSync(shots, { recursive: true }); return join(shots, name); };
