// The OpenPGP work, kept free of browser APIs so it can be tested under Node.
import * as openpgp from 'openpgp';

export async function unlockKey(armoredKey, passphrase) {
  const key = await openpgp.readPrivateKey({ armoredKey });
  if (key.isDecrypted()) return key;
  if (!passphrase) throw codedError('NEED_PASSPHRASE', 'Your key is protected by a passphrase.');
  try {
    return await openpgp.decryptKey({ privateKey: key, passphrase });
  } catch (err) {
    throw codedError('BAD_PASSPHRASE', 'That passphrase does not unlock your key.');
  }
}

export async function decryptArmored(armoredMessage, key) {
  let message;
  try {
    message = await openpgp.readMessage({ armoredMessage });
  } catch (err) {
    throw codedError('BAD_MESSAGE', `The encrypted text looks damaged: ${err.message}`);
  }
  try {
    const { data } = await openpgp.decrypt({ message, decryptionKeys: key });
    return data;
  } catch (err) {
    throw codedError('CANNOT_DECRYPT', `This message was not encrypted to your key, or it is corrupt. (${err.message})`);
  }
}

export function describeKey(key) {
  return {
    fingerprint: key.getFingerprint().toUpperCase(),
    userIDs: key.getUserIDs(),
    protected: !key.isDecrypted(),
  };
}

function codedError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}
