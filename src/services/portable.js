// Password protection applies only to the portable backup chosen by the user.
// Fixed parameters per format revision prevent files requesting arbitrary KDF work.
const format = 'budget-tracker-encrypted-v1';
const encoder = new TextEncoder();

function base64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
function bytes(text) {
  return Uint8Array.from(atob(text), c => c.charCodeAt(0));
}
async function derive(password, salt) {
  const raw = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function protectBackup(text, password) {
  if (typeof password !== 'string' || password.trim().length < 12) throw new Error('Use a passphrase of at least 12 characters');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(text));
  return JSON.stringify({ format, salt:base64(salt), iv:base64(iv), data:base64(new Uint8Array(encrypted)) });
}

export async function openBackup(text, password) {
  const record = JSON.parse(text);
  if (record?.format !== format) return text;
  if (!password) throw new Error('Enter the backup passphrase and select the file again');
  try {
    const salt = bytes(record.salt);
    const iv = bytes(record.iv);
    if (salt.length !== 16 || iv.length !== 12) throw new Error();
    const key = await derive(password, salt);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, bytes(record.data));
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('Incorrect passphrase or damaged backup');
  }
}

export async function readPortableFile(file, password) {
  if (!/\.zip$/i.test(file.name || '')) return openBackup(await file.text(), password);
  const { unzipSync, strFromU8 } = await import('fflate');
  const maxBytes = 64 * 1024 * 1024;
  if (file.size > maxBytes) throw new Error('Large ZIP. Extract its backup JSON and select it directly.');
  let matches = 0;
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter(entry) {
    if (!/^backup-\d{4}-\d{2}-\d{2}\.json$/.test(entry.name)) return false;
    if (++matches > 1 || entry.originalSize > maxBytes) throw new Error('Select one extracted backup JSON');
    return true;
  } });
  const [payload] = Object.values(entries);
  if (!payload) throw new Error('No Budget Tracker JSON found in ZIP');
  return openBackup(strFromU8(payload), password);
}
