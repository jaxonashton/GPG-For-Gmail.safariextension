import { send } from './browser-api.js';

const $ = (id) => document.getElementById(id);
const status = $('status');

function showStatus(text, isError) {
  status.textContent = text;
  status.className = isError ? 'error' : 'ok';
}

function showKey(res) {
  const info = $('current');
  if (!res.key) {
    info.textContent = 'No key saved.';
    $('remove').hidden = true;
    return;
  }
  info.textContent =
    `Saved key: ${res.key.userIDs.join(', ') || '(no user ID)'}\n` +
    `Fingerprint: ${res.key.fingerprint.replace(/(.{4})/g, '$1 ').trim()}\n` +
    (res.key.protected
      ? (res.passphraseSaved ? 'Passphrase: saved' : 'Passphrase: asked for when you decrypt')
      : 'This key has no passphrase.');
  $('remove').hidden = false;
}

async function refresh() {
  const res = await send({ type: 'getKeyInfo' });
  if (res.error) showStatus(res.error.message, true);
  else showKey(res);
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  showStatus('Checking key…');
  const res = await send({
    type: 'saveKey',
    privateKey: $('key').value.trim(),
    passphrase: $('passphrase').value,
    rememberPassphrase: $('remember').checked,
  });
  if (res.error) {
    showStatus(`Not saved: ${res.error.message}`, true);
    return;
  }
  $('key').value = '';
  $('passphrase').value = '';
  showStatus('Key saved.');
  showKey(res);
});

$('remove').addEventListener('click', async () => {
  const res = await send({ type: 'removeKey' });
  if (res.error) showStatus(res.error.message, true);
  else { showStatus('Key removed.'); showKey(res); }
});

refresh();
