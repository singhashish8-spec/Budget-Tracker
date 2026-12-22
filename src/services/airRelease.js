export function sequence(version) {
  if (typeof version !== 'string' || !/^[1-9]\d{0,2}(?:\.(?:0|[1-9]\d{0,2})){2}$/.test(version)) throw Error('Invalid version');
  return version.split('.').reduce((n, part) => n * 1000 + Number(part), 0);
}

export function availableRelease(data, status) {
  const incoming = sequence(data.version);
  if (status.next || incoming <= Math.max(sequence(status.version), status.highest || 0)) return null;
  if (!Number.isSafeInteger(data.size) || data.size < 1 || data.size > 8388608 ||
      typeof data.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(data.sha256) ||
      !Array.isArray(data.changes) || !data.changes.length || data.changes.length > 8 ||
      data.changes.some(s => typeof s !== 'string' || !s.trim() || s.length > 180)) throw Error('Invalid announcement');
  return data;
}
