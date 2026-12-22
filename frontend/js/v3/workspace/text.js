/** Text decoding for Workspace files: never turn unknown bytes into replacement characters. */

const BINARY_PROBE_BYTES = 8192;

function boundEncoding(bytes) {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  return null;
}

/**
 * Decode a buffer as text. Files that are not valid UTF-8 are read as Windows-1254 (Turkish; identical to
 * Windows-1252 except for six letters) because a lossy UTF-8 decode would destroy them on the next save.
 * @returns {{ text:string, encoding:string, eol:'\n'|'\r\n', binary:boolean }} text uses '\n' only.
 */
export function decodeText(buffer) {
  const bytes = new Uint8Array(buffer);
  let encoding = boundEncoding(bytes);
  if (!encoding && bytes.subarray(0, BINARY_PROBE_BYTES).includes(0)) {
    return { text:'', encoding:'binary', eol:'\n', binary:true };
  }
  let raw;
  if (encoding) raw = new TextDecoder(encoding).decode(bytes);
  else {
    try { raw = new TextDecoder('utf-8', { fatal:true }).decode(bytes); encoding = 'utf-8'; }
    catch { raw = new TextDecoder('windows-1254').decode(bytes); encoding = 'windows-1254'; }
  }
  // Only a file that uses CRLF throughout gets CRLF back; mixed files settle on '\n'.
  const crlf = (raw.match(/\r\n/g) || []).length;
  const lf = (raw.match(/\n/g) || []).length;
  return {
    text:raw.replace(/\r\n?/g, '\n'),
    encoding,
    eol:crlf && crlf === lf ? '\r\n' : '\n',
    binary:false,
  };
}
