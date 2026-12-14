// Runs on mail.google.com. Adds a floating "Decrypt" button. When clicked, it
// finds PGP messages on the page, asks the background to decrypt them, and
// shows the plaintext in place of the ciphertext.
//
// The original 2015 version depended on Gmail's internal class names, which
// have changed many times since. This one looks for the PGP markers in the
// page text instead, so it doesn't care how Gmail lays out its HTML.
import { send } from './browser-api.js';
import { extractPGP, BEGIN_MARKER, END_MARKER } from './pgp-blocks.js';

const HOST_ID = 'gpgmail-ui-host';
const DONE_ATTR = 'data-gpgmail-decrypted';

const host = document.createElement('div');
host.id = HOST_ID;
const shadow = host.attachShadow({ mode: 'closed' });
shadow.innerHTML = `
  <style>
    :host { all: initial; }
    .fab { position: fixed; right: 24px; bottom: 24px; z-index: 2147483646;
      font: 600 14px -apple-system, system-ui, sans-serif; color: #fff; background: #1a73e8;
      border: 0; border-radius: 20px; padding: 10px 18px; cursor: pointer;
      box-shadow: 0 2px 8px rgba(0,0,0,.3); }
    .fab:hover { background: #1765cc; }
    .fab[disabled] { opacity: .6; cursor: progress; }
    .backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.4); z-index: 2147483647;
      display: flex; align-items: center; justify-content: center; }
    .dialog { background: #fff; color: #202124; border-radius: 8px; padding: 20px 24px; width: 380px;
      font: 14px -apple-system, system-ui, sans-serif; box-shadow: 0 8px 28px rgba(0,0,0,.35); }
    .dialog h2 { font-size: 16px; margin: 0 0 8px; }
    .dialog p { margin: 0 0 14px; line-height: 1.4; }
    .dialog input[type=password] { width: 100%; box-sizing: border-box; padding: 8px; font-size: 14px;
      border: 1px solid #bbb; border-radius: 4px; margin-bottom: 10px; }
    .dialog label { display: block; margin-bottom: 14px; }
    .buttons { display: flex; justify-content: flex-end; gap: 8px; }
    .buttons button { font: 600 13px -apple-system, system-ui, sans-serif; padding: 7px 14px;
      border-radius: 4px; border: 1px solid #bbb; background: #fff; cursor: pointer; }
    .buttons button.primary { background: #1a73e8; border-color: #1a73e8; color: #fff; }
  </style>
  <button class="fab" type="button">🔓 Decrypt</button>
`;
const fab = shadow.querySelector('.fab');
fab.addEventListener('click', () => decryptPage().catch((err) => showMessage('Something went wrong', err.message)));

function mount() {
  if (!document.getElementById(HOST_ID)) document.body.appendChild(host);
}
mount();
// Gmail rebuilds large parts of the page; put the button back if it is removed.
new MutationObserver(mount).observe(document.body, { childList: true });

// The smallest elements that each contain a whole PGP message.
function findEncryptedElements() {
  const all = document.body.querySelectorAll('div, pre, td, blockquote, span, p');
  const hits = [];
  for (const el of all) {
    if (el.closest(`#${HOST_ID}, [${DONE_ATTR}], [contenteditable="true"]`)) continue;
    const text = el.textContent;
    if (!text.includes(BEGIN_MARKER) || !text.includes(END_MARKER)) continue;
    hits.push(el);
  }
  // Drop any element that has a smaller hit inside it.
  return hits.filter((el) => !hits.some((other) => other !== el && el.contains(other)));
}

async function decryptPage() {
  const elements = findEncryptedElements();
  if (elements.length === 0) {
    showMessage('Nothing to decrypt', 'Open an email that contains a PGP message, then click Decrypt.');
    return;
  }
  fab.disabled = true;
  try {
    let passphrase;
    for (const el of elements) {
      const blocks = extractPGP(el.innerText);
      const results = [];
      for (const armored of blocks) {
        let res = await send({ type: 'decrypt', armored, passphrase });
        while (res.error && (res.error.code === 'NEED_PASSPHRASE' || res.error.code === 'BAD_PASSPHRASE')) {
          passphrase = await askPassphrase(res.error.code === 'BAD_PASSPHRASE');
          if (passphrase === null) return; // user cancelled
          res = await send({ type: 'decrypt', armored, passphrase });
        }
        if (res.error && res.error.code === 'NO_KEY') {
          if (await confirm('No key yet', 'Add your private key in GPGmail settings first.', 'Open settings')) {
            await send({ type: 'openOptions' });
          }
          return;
        }
        results.push(res);
      }
      render(el, results);
    }
  } finally {
    fab.disabled = false;
  }
}

// Swaps each PGP block for its result, leaving the rest of the email (greeting,
// signature, quoted text) where it was.
function render(el, results) {
  const ranges = findBlockRanges(el);
  if (ranges.length !== results.length) {
    // Couldn't line the blocks up with the page text; show all results instead.
    el.replaceChildren(...results.map(resultBox));
    return;
  }
  for (let i = ranges.length - 1; i >= 0; i--) {
    ranges[i].deleteContents();
    ranges[i].insertNode(resultBox(results[i]));
  }
}

// DOM ranges covering "-----BEGIN PGP MESSAGE-----" through
// "-----END PGP MESSAGE-----", even when Gmail splits a block across many
// text nodes and elements.
function findBlockRanges(el) {
  const nodes = [];
  let text = '';
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    nodes.push({ node: n, start: text.length });
    text += n.data;
  }
  const locate = (offset) => {
    let i = nodes.length - 1;
    while (i > 0 && nodes[i].start > offset) i--;
    return [nodes[i].node, offset - nodes[i].start];
  };
  const ranges = [];
  let from = 0;
  for (;;) {
    const begin = text.indexOf(BEGIN_MARKER, from);
    if (begin === -1) break;
    const end = text.indexOf(END_MARKER, begin);
    if (end === -1) break;
    from = end + END_MARKER.length;
    const range = document.createRange();
    range.setStart(...locate(begin));
    // locate() on the last character, then step past it, so the end stays in
    // the same text node as the marker.
    const [endNode, endOffset] = locate(from - 1);
    range.setEnd(endNode, endOffset + 1);
    ranges.push(range);
  }
  return ranges;
}

// Plaintext is shown as text, never as HTML, so a message can't inject
// scripts or markup into Gmail.
function resultBox(res) {
  const box = document.createElement('div');
  box.setAttribute(DONE_ATTR, '');
  box.style.cssText = 'border-left:3px solid ' + (res.error ? '#c5221f' : '#1e8e3e') + ';padding:4px 0 4px 12px;margin:4px 0;';
  const label = document.createElement('div');
  label.style.cssText = 'font:600 12px system-ui,sans-serif;margin-bottom:6px;color:' + (res.error ? '#c5221f' : '#1e8e3e');
  label.textContent = res.error ? `Could not decrypt: ${res.error.message}` : 'Decrypted with GPGmail';
  box.appendChild(label);
  if (!res.error) {
    const pre = document.createElement('pre');
    pre.style.cssText = 'white-space:pre-wrap;word-wrap:break-word;font:inherit;margin:0;';
    pre.textContent = res.plaintext;
    box.appendChild(pre);
  }
  return box;
}

function openDialog(buildBody) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';
    const dialog = document.createElement('div');
    dialog.className = 'dialog';
    backdrop.appendChild(dialog);
    const close = (value) => { backdrop.remove(); resolve(value); };
    buildBody(dialog, close);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(null); });
    backdrop.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(null); });
    shadow.appendChild(backdrop);
    (dialog.querySelector('input') || dialog.querySelector('button.primary')).focus();
  });
}

function addHeading(dialog, title, body) {
  const h = document.createElement('h2');
  h.textContent = title;
  const p = document.createElement('p');
  p.textContent = body;
  dialog.append(h, p);
}

function addButtons(dialog, buttons) {
  const row = document.createElement('div');
  row.className = 'buttons';
  for (const [text, primary, onClick] of buttons) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    if (primary) b.className = 'primary';
    b.addEventListener('click', onClick);
    row.appendChild(b);
  }
  dialog.appendChild(row);
}

function showMessage(title, body) {
  return openDialog((dialog, close) => {
    addHeading(dialog, title, body);
    addButtons(dialog, [['OK', true, () => close(true)]]);
  });
}

function confirm(title, body, okText) {
  return openDialog((dialog, close) => {
    addHeading(dialog, title, body);
    addButtons(dialog, [['Cancel', false, () => close(false)], [okText, true, () => close(true)]]);
  }).then(Boolean);
}

function askPassphrase(wasWrong) {
  return openDialog((dialog, close) => {
    addHeading(dialog, wasWrong ? 'Wrong passphrase' : 'Passphrase needed',
      wasWrong ? 'That passphrase did not unlock your key. Try again.' : 'Enter the passphrase for your private key.');
    const input = document.createElement('input');
    input.type = 'password';
    input.autocomplete = 'off';
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') close(input.value); });
    dialog.appendChild(input);
    addButtons(dialog, [['Cancel', false, () => close(null)], ['Unlock', true, () => close(input.value)]]);
  });
}
