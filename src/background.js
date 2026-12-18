// Runs in the extension's background, away from the Gmail page. The private
// key never leaves here: the page sends ciphertext in and gets plaintext back.
import * as openpgp from 'openpgp';
import { api } from './browser-api.js';
import { decryptArmored, describeKey, unlockKey } from './pgp.js';
import { checkForUpdate } from './update.js';

let unlockedKey = null; // kept in memory only, dropped when Safari unloads the worker

async function getSettings() {
  return api.storage.local.get(['privateKey', 'passphrase']);
}

async function getDecryptionKey(passphrase) {
  if (unlockedKey) return unlockedKey;
  const settings = await getSettings();
  if (!settings.privateKey) throw codedError('NO_KEY', 'No private key has been added yet.');
  const key = await unlockKey(settings.privateKey, passphrase || settings.passphrase);
  unlockedKey = key;
  return key;
}

async function handleDecrypt({ armored, passphrase }) {
  const key = await getDecryptionKey(passphrase);
  return { plaintext: await decryptArmored(armored, key) };
}

async function handleSaveKey({ privateKey, passphrase, rememberPassphrase }) {
  const key = await openpgp.readPrivateKey({ armoredKey: privateKey });
  if (passphrase) await unlockKey(privateKey, passphrase); // throws if it's wrong
  unlockedKey = null;
  await api.storage.local.set({ privateKey: key.armor() });
  if (rememberPassphrase && passphrase) await api.storage.local.set({ passphrase });
  else await api.storage.local.remove('passphrase');
  return { key: describeKey(key), passphraseSaved: Boolean(rememberPassphrase && passphrase) };
}

async function handleGetKeyInfo() {
  const settings = await getSettings();
  if (!settings.privateKey) return { key: null };
  const key = await openpgp.readPrivateKey({ armoredKey: settings.privateKey });
  return { key: describeKey(key), passphraseSaved: Boolean(settings.passphrase) };
}

async function handleRemoveKey() {
  unlockedKey = null;
  await api.storage.local.remove(['privateKey', 'passphrase']);
  return { key: null };
}

const handlers = {
  decrypt: handleDecrypt,
  saveKey: handleSaveKey,
  getKeyInfo: handleGetKeyInfo,
  removeKey: handleRemoveKey,
  forgetPassphrase: async () => { unlockedKey = null; return {}; },
  checkUpdate: () => checkForUpdate({
    store: api.storage.local,
    fetchFn: (...args) => fetch(...args),
    currentVersion: api.runtime.getManifest().version,
  }),
  openOptions: async () => { await api.runtime.openOptionsPage(); return {}; },
};

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only accept messages from this extension's own pages and content scripts.
  if (sender.id && sender.id !== api.runtime.id) return false;
  const handler = handlers[message && message.type];
  if (!handler) return false;
  handler(message)
    .then(sendResponse)
    .catch((err) => sendResponse({ error: { code: err.code || 'FAILED', message: err.message } }));
  return true; // keep the channel open for the async reply
});

function codedError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

// Open a welcome page the first time the extension is installed (not on updates).
api.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    api.tabs.create({ url: api.runtime.getURL('welcome.html') });
  }
});
