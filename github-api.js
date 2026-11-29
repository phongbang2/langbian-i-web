import { decodeBackup } from './save-backup.js';

export const saveRepository = 'phongbang2/langbian-i-saves';
const endpoint = 'https://api.github.com/repos/' + saveRepository;

async function request(token, path, options = {}) {
  const response = await fetch(endpoint + path, {
    ...options,
    cache: 'no-store',
    signal: AbortSignal.timeout(30000),
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...options.headers,
      Authorization: 'Bearer ' + token,
    },
  });
  if (response.status === 401) throw new Error('Mã GitHub không hợp lệ hoặc đã hết hạn.');
  if (response.status === 403) throw new Error('GitHub từ chối truy cập. Kiểm tra quyền Contents và hạn mức yêu cầu.');
  if (response.status === 409 || response.status === 422) {
    throw new Error('Bản lưu trên GitHub đã thay đổi. Bấm lấy lại thông tin rồi thử gửi lại.');
  }
  return response;
}

export async function verifyRepository(token) {
  const response = await request(token, '');
  if (!response.ok) throw new Error('Không truy cập được kho bản lưu. Kiểm tra mã đã được cấp cho langbian-i-saves.');
  const repository = await response.json();
  if (!repository.private || repository.full_name !== saveRepository) {
    throw new Error('Kho bản lưu cần đúng kho riêng tư langbian-i-saves.');
  }
}

export async function readGitHubSave(token) {
  const response = await request(token, '/contents/save.json');
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Không đọc được bản lưu GitHub (' + response.status + ').');
  const metadata = await response.json();
  if (metadata.type !== 'file' || !/^[a-f0-9]{40}$/.test(metadata.sha)
      || metadata.size > 24 * 1024 * 1024) throw new Error('Tệp bản lưu không hợp lệ hoặc quá lớn.');
  const content = await request(token, '/git/blobs/' + metadata.sha, {
    headers: { Accept: 'application/vnd.github.raw+json' },
  });
  if (!content.ok) throw new Error('Không tải được nội dung bản lưu.');
  const backup = await content.json();
  decodeBackup(backup);
  return { sha: metadata.sha, backup };
}

export async function writeGitHubSave(token, backup, previousSha) {
  decodeBackup(backup);
  const data = new TextEncoder().encode(JSON.stringify(backup));
  if (data.length > 24 * 1024 * 1024) throw new Error('Bản lưu quá lớn để đồng bộ từ trình duyệt.');
  let binary = '';
  for (const byte of data) binary += String.fromCharCode(byte);
  const body = {
    message: 'Save LangBiAn I progress',
    content: btoa(binary),
  };
  if (previousSha) body.sha = previousSha;
  const response = await request(token, '/contents/save.json', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Chưa gửi được bản lưu. Kiểm tra quyền Contents: Read and write.');
  return response.json();
}
