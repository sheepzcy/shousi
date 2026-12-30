const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'change-me';

const DATA_FILE =
  process.env.DATA_FILE ||
  (fs.existsSync('/data')
    ? '/data/data.json'
    : path.join(__dirname, 'data.json'));

function defaultData() {
  return {
    stats: {
      shou: {
        fans: 1554000,
        updatedAt: new Date().toISOString()
      },
      pang: {
        fans: 0,
        updatedAt: null
      }
    },
    works: [],
    mods: []
  };
}

function normalizeWork(w) {
  const page = w.page === 'pang' ? 'pang' : 'shou';

  let category = w.category;
  if (category !== 'clip' && category !== 'fanart') {
    category = page === 'pang' ? 'clip' : 'fanart';
  }

  return {
    ...w,
    page,
    category,
    approved: !!w.approved
  };
}

function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const init = defaultData();
    fs.writeFileSync(DATA_FILE, JSON.stringify(init, null, 2));
    return init;
  }

  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));

  // 兼容旧版 stats：旧结构可能是 data.stats.fans
  if (!data.stats || typeof data.stats.fans === 'number') {
    const oldFans = data.stats?.fans || 1554000;
    const oldUpdated = data.stats?.updatedAt || new Date().toISOString();

    data.stats = {
      shou: {
        fans: oldFans,
        updatedAt: oldUpdated
      },
      pang: {
        fans: 0,
        updatedAt: null
      }
    };
  }

  if (!data.stats.shou) {
    data.stats.shou = {
      fans: 1554000,
      updatedAt: new Date().toISOString()
    };
  }

  if (!data.stats.pang) {
    data.stats.pang = {
      fans: 0,
      updatedAt: null
    };
  }

  if (!Array.isArray(data.works)) data.works = [];
  if (!Array.isArray(data.mods)) data.mods = [];

  // 旧投稿没有 page/category 时自动补全，不会丢失
  data.works = data.works.map(normalizeWork);

  return data;
}

function saveData(data) {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- 粉丝数 ----------
app.get('/api/stats', (req, res) => {
  const data = loadData();
  const page = req.query.page === 'pang' ? 'pang' : 'shou';

  res.json(data.stats[page] || {
    fans: 0,
    updatedAt: null
  });
});

// ---------- 作品墙 / 切片墙 ----------
app.get('/api/works', (req, res) => {
  const data = loadData();
  const page = req.query.page;
  const category = req.query.category;

  let list = data.works.filter(w => w.approved);

  if (page === 'pang' || page === 'shou') {
    list = list.filter(w => w.page === page);
  }

  if (category === 'clip' || category === 'fanart') {
    list = list.filter(w => w.category === category);
  }

  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(list);
});

app.post('/api/works', (req, res) => {
  const {
    title,
    author,
    link,
    type,
    desc,
    thumb,
    page,
    category
  } = req.body;

  if (!title || !author || !link) {
    return res.status(400).json({
      error: '标题、作者、链接为必填项'
    });
  }

  const targetPage = page === 'pang' ? 'pang' : 'shou';

  const targetCategory =
    targetPage === 'pang'
      ? 'clip'
      : category === 'clip'
        ? 'clip'
        : 'fanart';

  const data = loadData();

  const work = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: String(title).slice(0, 100),
    author: String(author).slice(0, 50),
    link: String(link).slice(0, 500),
    type: String(type || '其他').slice(0, 20),
    desc: String(desc || '').slice(0, 500),
    thumb: String(thumb || '').slice(0, 500),
    page: targetPage,
    category: targetCategory,
    createdAt: new Date().toISOString(),
    approved: false
  };

  data.works.push(work);
  saveData(data);

  res.json({
    ok: true,
    message: '投稿已提交，等待审核',
    id: work.id
  });
});

// ---------- 模组推荐 ----------
function isAllowedVideoLink(link) {
  return /(douyin\.com|iesdouyin\.com|bilibili\.com|b23\.tv)/i.test(
    String(link || '')
  );
}

app.get('/api/mods', (req, res) => {
  const data = loadData();

  const list = data.mods
    .filter(m => m.approved)
    .sort((a, b) => (b.likes || 0) - (a.likes || 0));

  res.json(list);
});

app.post('/api/mods', (req, res) => {
  const { title, author, link } = req.body;

  if (!title || !author || !link) {
    return res.status(400).json({
      error: '模组标题、推荐人、链接为必填项'
    });
  }

  if (!isAllowedVideoLink(link)) {
    return res.status(400).json({
      error: '仅接受抖音或B站链接'
    });
  }

  const platform = /(douyin\.com|iesdouyin\.com)/i.test(link)
    ? '抖音'
    : 'B站';

  const data = loadData();

  const mod = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: String(title).slice(0, 80),
    author: String(author).slice(0, 40),
    link: String(link).slice(0, 500),
    platform,
    likes: 0,
    approved: false,
    createdAt: new Date().toISOString()
  };

  data.mods.push(mod);
  saveData(data);

  res.json({
    ok: true,
    message: '推荐已提交，等待审核',
    id: mod.id
  });
});

app.post('/api/mods/:id/like', (req, res) => {
  const data = loadData();
  const mod = data.mods.find(
    m => m.id === req.params.id && m.approved
  );

  if (!mod) {
    return res.status(404).json({
      error: 'not found'
    });
  }

  // 只有明确传 delta=-1 时才取消点赞，其余情况均为点赞
  const delta = Number(req.body?.delta) === -1 ? -1 : 1;

  mod.likes = Math.max(0, (mod.likes || 0) + delta);
  saveData(data);

  res.json({
    ok: true,
    likes: mod.likes
  });
});

// ---------- 管理鉴权 ----------
function auth(req, res, next) {
  const token =
    req.headers['x-admin-token'] || req.query.token;

  if (token !== ADMIN_TOKEN) {
    return res.status(401).json({
      error: 'unauthorized'
    });
  }

  next();
}

app.get('/api/admin/works', auth, (req, res) => {
  res.json(
    loadData().works.filter(w => !w.approved)
  );
});

app.post('/api/admin/works/:id/approve', auth, (req, res) => {
  const data = loadData();
  const w = data.works.find(x => x.id === req.params.id);

  if (!w) {
    return res.status(404).json({
      error: 'not found'
    });
  }

  w.approved = true;
  saveData(data);

  res.json({ ok: true });
});

app.delete('/api/admin/works/:id', auth, (req, res) => {
  const data = loadData();
  data.works = data.works.filter(
    x => x.id !== req.params.id
  );
  saveData(data);

  res.json({ ok: true });
});

app.get('/api/admin/mods', auth, (req, res) => {
  res.json(
    loadData().mods.filter(m => !m.approved)
  );
});

app.post('/api/admin/mods/:id/approve', auth, (req, res) => {
  const data = loadData();
  const m = data.mods.find(x => x.id === req.params.id);

  if (!m) {
    return res.status(404).json({
      error: 'not found'
    });
  }

  m.approved = true;
  saveData(data);

  res.json({ ok: true });
});

app.delete('/api/admin/mods/:id', auth, (req, res) => {
  const data = loadData();
  data.mods = data.mods.filter(
    x => x.id !== req.params.id
  );
  saveData(data);

  res.json({ ok: true });
});

// 按页面更新粉丝数：page=shou 或 page=pang
app.post('/api/admin/stats', auth, (req, res) => {
  const { fans, page } = req.body;

  if (typeof fans !== 'number' || !Number.isFinite(fans) || fans < 0) {
    return res.status(400).json({
      error: 'fans 需为非负数字'
    });
  }

  const targetPage = page === 'pang' ? 'pang' : 'shou';
  const data = loadData();

  data.stats[targetPage] = {
    fans,
    updatedAt: new Date().toISOString()
  };

  saveData(data);

  res.json(data.stats[targetPage]);
});

// ---------- 定时拉取粉丝数占位 ----------
async function fetchFansFromSource() {
  // TODO: 接入第三方数据 API
  return null;
}

setInterval(async () => {
  try {
    const fans = await fetchFansFromSource();

    if (typeof fans === 'number' && Number.isFinite(fans) && fans >= 0) {
      const data = loadData();

      data.stats.shou = {
        fans,
        updatedAt: new Date().toISOString()
      };

      saveData(data);
      console.log('瘦司MC粉丝数已更新:', fans);
    }
  } catch (e) {
    console.error('拉取粉丝数失败:', e.message);
  }
}, 24 * 60 * 60 * 1000);

app.listen(PORT, () => {
  console.log(`服务已启动: http://localhost:${PORT}`);
  console.log(`数据文件: ${DATA_FILE}`);
  console.log(`管理 Token: ${ADMIN_TOKEN}`);
});
