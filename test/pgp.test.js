import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as openpgp from 'openpgp';
import { unlockKey, decryptArmored, describeKey } from '../src/pgp.js';
import { extractPGP } from '../src/pgp-blocks.js';

const PASS = 'correct horse battery staple';
const { privateKey, publicKey } = await openpgp.generateKey({
  type: 'ecc', curve: 'curve25519Legacy', userIDs: [{ name: 'Test User', email: 'test@example.com' }], passphrase: PASS,
});
const encrypt = async (text) => openpgp.encrypt({
  message: await openpgp.createMessage({ text }),
  encryptionKeys: await openpgp.readKey({ armoredKey: publicKey }),
});

test('decrypts a message with the right passphrase', async () => {
  const key = await unlockKey(privateKey, PASS);
  const armored = await encrypt('hello from 2026');
  assert.equal(await decryptArmored(armored, key), 'hello from 2026');
});

test('asks for a passphrase when none is given', async () => {
  await assert.rejects(unlockKey(privateKey, ''), { code: 'NEED_PASSPHRASE' });
});

test('rejects a wrong passphrase', async () => {
  await assert.rejects(unlockKey(privateKey, 'nope'), { code: 'BAD_PASSPHRASE' });
});

test('reports a message for someone else', async () => {
  const other = await openpgp.generateKey({ type: 'ecc', userIDs: [{ name: 'Other' }] });
  const armored = await openpgp.encrypt({
    message: await openpgp.createMessage({ text: 'secret' }),
    encryptionKeys: await openpgp.readKey({ armoredKey: other.publicKey }),
  });
  await assert.rejects(decryptArmored(armored, await unlockKey(privateKey, PASS)), { code: 'CANNOT_DECRYPT' });
});

test('describes the key', async () => {
  const info = describeKey(await openpgp.readPrivateKey({ armoredKey: privateKey }));
  assert.deepEqual(info.userIDs, ['Test User <test@example.com>']);
  assert.equal(info.protected, true);
  assert.match(info.fingerprint, /^[0-9A-F]{40}$/);
});

test('extracts and repairs blocks the way Gmail renders them', async () => {
  const key = await unlockKey(privateKey, PASS);
  const a = await encrypt('first');
  const b = await encrypt('second\nline two');
  // Gmail-style mangling: indentation, non-breaking spaces, extra blank lines, CRLF.
  const mangle = (s) => s.split('\n').map((l) => '  ' + l + '  ').join('\r\n\r\n');
  const page = `Hi there,\n\n${mangle(a)}\n\nand also\n${mangle(b)}\n-- \nsig`;
  const blocks = extractPGP(page);
  assert.equal(blocks.length, 2);
  assert.equal(await decryptArmored(blocks[0], key), 'first');
  assert.equal(await decryptArmored(blocks[1], key), 'second\nline two');
});

test('handles a missing blank line after the armor header', async () => {
  const key = await unlockKey(privateKey, PASS);
  const armored = (await encrypt('tight')).replace('-----BEGIN PGP MESSAGE-----\n\n', '-----BEGIN PGP MESSAGE-----\n');
  assert.equal(await decryptArmored(extractPGP(armored)[0], key), 'tight');
});

test('finds nothing in plain text', () => {
  assert.deepEqual(extractPGP('just a normal email'), []);
});
