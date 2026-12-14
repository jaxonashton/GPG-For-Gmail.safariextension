// Finds armored PGP messages in text copied out of a web page.
// Gmail renders mail with non-breaking spaces and indented lines, which
// break the armor format, so each line is cleaned up before it is parsed.

const BLOCK_RE = /-----BEGIN PGP MESSAGE-----[\s\S]*?-----END PGP MESSAGE-----/g;

export const BEGIN_MARKER = '-----BEGIN PGP MESSAGE-----';
export const END_MARKER = '-----END PGP MESSAGE-----';

export function extractPGP(text) {
  const normalized = text.replace(/ /g, ' ').replace(/\r\n?/g, '\n');
  const blocks = normalized.match(BLOCK_RE) || [];
  return blocks.map(cleanBlock);
}

function cleanBlock(block) {
  const lines = block.split('\n').map((line) => line.trim());
  // Armor needs exactly one blank line between the headers and the body.
  // Copying from a page sometimes drops it, or adds extra ones.
  const out = [lines[0]];
  let i = 1;
  while (i < lines.length && /^[A-Za-z-]+: /.test(lines[i])) out.push(lines[i++]);
  out.push('');
  for (; i < lines.length; i++) if (lines[i] !== '') out.push(lines[i]);
  return out.join('\n');
}
