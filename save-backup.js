export const savePrefix = '/nostalgist/persistent/saves/mkxp-z/';
export const statePrefix = '/nostalgist/persistent/states/mkxp-z/';

export function encodeBackup(records) {
  const files = records.filter(file => file.path.startsWith(savePrefix) || file.path.startsWith(statePrefix));
  if (!files.length) throw new Error('Chưa có bản lưu. Hãy quay về game và chọn “Lưu lại” trước.');
  return {
    format: 'langbian-i-save', version: 1, savedAt: new Date().toISOString(),
    files: files.map(file => {
      let binary = '';
      for (const byte of file.data) binary += String.fromCharCode(byte);
      return { path: file.path, base64: btoa(binary) };
    }),
  };
}

export function decodeBackup(backup) {
  if (backup?.format !== 'langbian-i-save' || backup.version !== 1
      || !Array.isArray(backup.files) || !backup.files.length || backup.files.length > 200) {
    throw new Error('Bản lưu không đúng định dạng.');
  }
  const paths = new Set();
  let total = 0;
  return backup.files.map(file => {
    if (typeof file.path !== 'string' || typeof file.base64 !== 'string'
        || !(file.path.startsWith(savePrefix) || file.path.startsWith(statePrefix))
        || file.path.slice(1).split('/').some(part => !part || part === '..' || part === '.')
        || file.path.includes('\\') || paths.has(file.path)) {
      throw new Error('Đường dẫn trong bản lưu không hợp lệ.');
    }
    paths.add(file.path);
    total += file.base64.length;
    if (total > 48 * 1024 * 1024) throw new Error('Bản lưu quá lớn.');
    const binary = atob(file.base64);
    const data = Uint8Array.from(binary, char => char.charCodeAt(0));
    return { path: file.path, data };
  });
}

