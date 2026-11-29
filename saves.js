// WasmFS does not expose IDBFS. Persist the core's save directories explicitly.
export async function restoreSaves(emulator, directories) {
  const fs = emulator.getEmscriptenFS();
  const status = document.createElement('span');
  status.id = 'save-status';
  status.setAttribute('role', 'status');
  status.style.cssText = 'font-size:12px;color:#e6c27f;padding:6px;max-width:280px';
  document.getElementById('toolbar').prepend(status);
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('langbian-game-saves', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const records = await new Promise((resolve, reject) => {
    const transaction = database.transaction('files');
    const request = transaction.objectStore('files').getAll();
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
  });
  const previous = new Map();
  for (const directory of directories) fs.mkdirTree(directory);
  for (const record of records) {
    if (!directories.some(directory => record.path.startsWith(directory + '/'))) continue;
    fs.mkdirTree(record.path.slice(0, record.path.lastIndexOf('/')));
    fs.writeFile(record.path, record.data);
    previous.set(record.path, record.data);
  }
  status.textContent = previous.size
    ? 'Đã khôi phục dữ liệu lưu. Chọn Tiếp tục.'
    : 'Chưa có dữ liệu lưu. Dùng “Lưu lại” trong game.';

  function collect(directory, result) {
    let entries;
    try {
      entries = fs.readdir(directory);
    } catch (error) {
      if (error.errno === 44) return; // ENOENT before the core creates its folder.
      throw error;
    }
    for (const entry of entries) {
      if (entry === '.' || entry === '..') continue;
      const path = directory + '/' + entry;
      if ((fs.stat(path).mode & 0o170000) === 0o040000) collect(path, result);
      else {
        const data = fs.readFile(path);
        if (data.length) result.push({ path, data });
      }
    }
  }

  let pendingWrite;
  function persist() {
    if (!pendingWrite) {
      pendingWrite = persistFiles().finally(() => { pendingWrite = null; });
    }
    return pendingWrite;
  }
  async function persistFiles() {
    try {
      const files = [];
      for (const directory of directories) collect(directory, files);
      const changed = files.filter(file => {
        const old = previous.get(file.path);
        return !old || old.length !== file.data.length
          || file.data.some((value, index) => value !== old[index]);
      });
      if (!changed.length) return;
      status.textContent = 'Đang ghi dữ liệu lưu…';
      await new Promise((resolve, reject) => {
        const transaction = database.transaction('files', 'readwrite');
        for (const file of changed) transaction.objectStore('files').put(file, file.path);
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error || new Error('Save aborted'));
      });
      for (const file of changed) previous.set(file.path, file.data);
      status.textContent = 'Đã lưu trên trình duyệt · ' + new Date().toLocaleTimeString('vi');
    } catch (error) {
      console.error('Save persistence failed', error);
      status.textContent = 'Chưa ghi được dữ liệu lưu. Hãy giữ trang mở và kiểm tra dung lượng trình duyệt.';
      return false;
    }
  }
  return {
    start() {
      const githubButton = document.createElement('button');
      githubButton.type = 'button';
      githubButton.textContent = 'Lưu GitHub';
      githubButton.addEventListener('click', async () => {
        githubButton.disabled = true;
        if (await persist() === false) {
          githubButton.disabled = false;
          return;
        }
        location.href = 'github-saves.html';
      });
      document.querySelector('#toolbar nav').prepend(githubButton);
      setInterval(persist, 1000);
      document.addEventListener('visibilitychange', persist);
      window.addEventListener('pagehide', persist);
      persist();
    },
  };
}
