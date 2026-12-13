// SPDX-License-Identifier: GPL-3.0-only
import {basename, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {activePayload, currentDirectory, registrationLock, restorePayload} from './payload.mjs';

let payload = activePayload(import.meta.dirname);
if (payload && basename(payload.location) !== currentDirectory) {
  let unlock;
  try {
    unlock = registrationLock(import.meta.dirname);
    restorePayload(import.meta.dirname);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  } finally {
    unlock?.();
  }
  payload = activePayload(import.meta.dirname);
}
if (!payload) throw Error('Managed TubeLens installation is missing');
await import(pathToFileURL(join(payload.location, 'native', 'host.mjs')).href);
