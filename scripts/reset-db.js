const fs = require('fs');
for (const f of ['data.sqlite', 'data.sqlite-wal', 'data.sqlite-shm']) {
  fs.rmSync(f, { force: true });
}