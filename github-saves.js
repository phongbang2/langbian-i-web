import { decodeBackup, encodeBackup } from './save-backup.js';
import { readGitHubSave, verifyRepository, writeGitHubSave } from './github-api.js';

const form = document.getElementById('connection');
const input = document.getElementById('github-token');
const connect = document.getElementById('connect');
const disconnect = document.getElementById('disconnect');
const upload = document.getElementById('upload');
const download = document.getElementById('download');
const status = document.getElementById('status');
const remoteInfo = document.getElementById('remote-info');
let token;
let busy = false;

function updateButtons() {
  connect.disabled = busy;
  input.disabled = busy;
  disconnect.disabled = busy;
  disconnect.hidden = !token;
  upload.disabled = busy || !token;
  download.disabled = busy || !token;
}

function dateOf(backup) {
  const date = new Date(backup.savedAt);
  return Number.isNaN(date.valueOf()) ? 'không rõ thời gian' : date.toLocaleString('vi');
}

function showRemote(remote) {
  remoteInfo.textContent = remote
    ? 'Bản lưu trên GitHub được tạo lúc ' + dateOf(remote.backup)
    : 'Kho GitHub chưa có bản lưu. Gửi bản lưu từ thiết bị đã chơi trước.';
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('langbian-game-saves', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readLocal() {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('files');
      const request = transaction.objectStore('files').getAll();
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { database.close(); }
}

async function writeLocal(files) {
  const database = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('files', 'readwrite');
      for (const file of files) transaction.objectStore('files').put(file, file.path);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { database.close(); }
}

async function run(action) {
  if (busy) return;
  busy = true;
  updateButtons();
  try {
    await action();
  } catch (error) {
    status.textContent = error.name === 'TimeoutError' || error.name === 'TypeError'
      ? 'Kết nối GitHub bị gián đoạn. Hãy kiểm tra mạng rồi thử lại.'
      : error.message || 'Chưa hoàn tất. Hãy kiểm tra mạng và thử lại.';
  } finally {
    busy = false;
    updateButtons();
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const candidate = input.value.trim();
  input.value = '';
  if (!candidate) return;
  token = null;
  run(async () => {
    status.textContent = 'Đang kiểm tra kết nối GitHub…';
    await verifyRepository(candidate);
    const remote = await readGitHubSave(candidate);
    token = candidate;
    showRemote(remote);
    status.textContent = 'Đã kết nối. Chọn gửi hoặc lấy bản lưu.';
  });
});

disconnect.addEventListener('click', () => {
  token = null;
  input.value = '';
  remoteInfo.textContent = 'Kết nối để xem bản lưu trên GitHub.';
  status.textContent = 'Đã ngắt kết nối.';
  updateButtons();
});

upload.addEventListener('click', () => run(async () => {
  const backup = encodeBackup(await readLocal());
  status.textContent = 'Đang kiểm tra bản lưu trên GitHub…';
  const current = await readGitHubSave(token);
  showRemote(current);
  if (current && !confirm('Thay bản trên GitHub tạo lúc ' + dateOf(current.backup)
      + ' bằng tiến độ trên máy này? Bản cũ vẫn có trong lịch sử kho.')) {
    status.textContent = 'Đã giữ bản lưu trên GitHub.';
    return;
  }
  status.textContent = 'Đang gửi bản lưu lên GitHub…';
  await writeGitHubSave(token, backup, current?.sha);
  showRemote({ backup });
  status.textContent = 'Đã lưu lên GitHub. Bạn có thể lấy bản lưu trên thiết bị khác.';
}));

download.addEventListener('click', () => run(async () => {
  status.textContent = 'Đang tải bản lưu GitHub…';
  const current = await readGitHubSave(token);
  showRemote(current);
  if (!current) throw new Error('Chưa có bản lưu trên GitHub để lấy.');
  const files = decodeBackup(current.backup);
  if (!confirm('Lấy bản lưu tạo lúc ' + dateOf(current.backup)
      + '? Các ô lưu trùng tên trên thiết bị này sẽ được thay bằng bản GitHub.')) {
    status.textContent = 'Đã giữ bản lưu trên thiết bị này.';
    return;
  }
  await writeLocal(files);
  status.textContent = 'Đã lấy bản lưu. Bấm “Quay về game” rồi chọn “Tiếp tục”.';
}));
