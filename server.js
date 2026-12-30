const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'change-me';
const DATA_FILE = process.env.DATA_FILE || (fs.existsSync('/data') ? '/data/data.json' : path.join(__dirname, 'data.json'));

function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const init = { stats: { fans: 1554000, updatedAt: new Date().toISOString() }, works: [] };
    fs.writeFileSync(DATA_FILE, JSON.stringify(init, null, 2));
    return init;
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
}
function saveData(data) {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.get('/api/stats', (req, res) => res.json(loadData().stats));
app.get('/api/works', (req, res) => {
  const data = loadData();
  res.json(data.works.filter(w => w.approved).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
});
app.post('/api/works', (req, res) => {
  const { title, author, link, type, desc, thumb } = req.body;
  if (!title || !author || !link) return res.status(400).json({ error: '标题、作者、作品链接为必填项' });
  const data = loadData();
  const work = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: String(title).slice(0, 100), author: String(author).slice(0, 50), link: String(link).slice(0, 500), type: String(type || '其他').slice(0, 20), desc: String(desc || '').slice(0, 500), thumb: String(thumb || '').slice(0, 500), createdAt: new Date().toISOString(), approved: false };
  data.works.push(work);
  saveData(data);
  res.json({ ok: true, message: '投稿已提交,等待审核', id: work.id });
});
function auth(req, res, next) {
  const token = req.headers['x-admin-token'] || req.query.token;
  if (token !== ADMIN_TOKEN) return res.status(401).json({ error: 'unauthorized' });
  next();
}
app.get('/api/admin/works', auth, (req, res) => res.json(loadData().works.filter(w => !w.approved)));
app.post('/api/admin/works/:id/approve', auth, (req, res) => {
  const data = loadData();
  const w = data.works.find(x => x.id === req.params.id);
  if (!w) return res.status(404).json({ error: 'not found' });
  w.approved = true; saveData(data); res.json({ ok: true });
});
app.delete('/api/admin/works/:id', auth, (req, res) => {
  const data = loadData(); data.works = data.works.filter(x => x.id !== req.params.id); saveData(data); res.json({ ok: true });
});
app.post('/api/admin/stats', auth, (req, res) => {
  const { fans } = req.body;
  if (typeof fans !== 'number') return res.status(400).json({ error: 'fans 需为数字' });
  const data = loadData(); data.stats.fans = fans; data.stats.updatedAt = new Date().toISOString(); saveData(data); res.json(data.stats);
});
setInterval(async () => {
  try {
    const fans = null; // TODO 接入第三方API
    if (typeof fans === 'number') { const data = loadData(); data.stats.fans = fans; data.stats.updatedAt = new Date().toISOString(); saveData(data); }
  } catch (e) { console.error(e.message); }
}, 86400000);
app.listen(PORT, () => console.log(`服务已启动: http://localhost:${PORT}`));
