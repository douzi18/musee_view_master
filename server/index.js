import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  ok,
  fail,
  loginUser,
  registerUser,
  getQuestionOrder,
  getConcreteQuestion,
  getChatHistory,
  appendChat,
  getNote,
  saveNote,
  addQuestionFromUpload,
  savePosition,
  getFolderDetails,
} from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(__dirname, 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const app = express();
const PORT = 8080;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(UPLOAD_DIR));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `${Date.now()}${ext}`);
  },
});
const upload = multer({ storage });

// ---------- helpers ----------

function sendSseText(res, text) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const chunks = text.match(/.{1,8}/gs) || [text];
  let i = 0;
  const timer = setInterval(() => {
    if (i >= chunks.length) {
      res.write('event: end\ndata: [DONE]\n\n');
      res.end();
      clearInterval(timer);
      return;
    }
    res.write(`data: ${chunks[i]}\n\n`);
    i += 1;
  }, 80);
  reqOnClose(res, () => clearInterval(timer));
}

function sendSseOpenAiFormat(res, text) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const chunks = text.match(/.{1,6}/gs) || [text];
  let i = 0;
  const timer = setInterval(() => {
    if (i >= chunks.length) {
      res.write('event: end\ndata: [DONE]\n\n');
      res.end();
      clearInterval(timer);
      return;
    }
    const payload = JSON.stringify({
      choices: [{ delta: { content: chunks[i] } }],
    });
    res.write(`data: ${payload}\n\n`);
    i += 1;
  }, 80);
  reqOnClose(res, () => clearInterval(timer));
}

function reqOnClose(res, fn) {
  res.on('close', fn);
}

function mockAiReply(content, mode) {
  const userText = decodeURIComponent(content || '');
  const replies = {
    default: `关于「${userText}」，我来帮你分析一下：这道题的关键在于理解题意，逐步推导即可得出答案。`,
    wrong: `你提到的「${userText}」是一个常见的易错点。正确思路应该是先检查已知条件，再按步骤求解。`,
    inspiration: `💡 启发思路：针对「${userText}」，可以先从定义出发，尝试用类比的方法理解。`,
    feiman: `让我用费曼学习法解释「${userText}」：想象你在教一个完全不懂的人，用最简单的语言描述核心概念。`,
    explanation: `个性化解析「${userText}」：根据你的学习情况，建议先从基础公式回顾，再结合例题练习。`,
  };
  return replies[mode] || replies.default;
}

function handleSseChat(req, res, chatType, sseMode) {
  const { content, qid, sid } = req.query;
  if (!sid) {
    return res.status(401).json(fail('请先登录'));
  }
  const reply = mockAiReply(content, sseMode);
  if (qid && content) {
    appendChat(qid, chatType, decodeURIComponent(content), reply);
  }
  if (sseMode === 'default' || sseMode === 'wrong') {
    sendSseText(res, reply);
  } else {
    sendSseOpenAiFormat(res, reply);
  }
}

function handleAudioStream(req, res, chatType) {
  const { qid, sid } = req.query;
  if (!sid) {
    return res.status(401).json(fail('请先登录'));
  }
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const reply = mockAiReply('（语音输入）', chatType === 'wrongAnswer' ? 'wrong' : chatType);
  if (qid) {
    appendChat(qid, chatType, '（语音消息）', reply);
  }

  const payload = JSON.stringify({
    choices: [{ delta: { content: reply } }],
  });
  res.write(`data: ${payload}\n\n`);
  res.write('event: end\ndata: [DONE]\n\n');
  res.end();
}

// ---------- auth ----------

app.get('/api/student/login', (req, res) => {
  const { username, password } = req.query;
  const result = loginUser(username, password);
  if (!result.success) {
    return res.json(fail(result.msg));
  }
  res.json(ok([result.sid, result.token]));
});

app.post('/api/student/register', (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !password || !email) {
    return res.json(fail('请填写完整信息'));
  }
  const result = registerUser({ username, email, password });
  if (!result.success) {
    return res.json(fail(result.msg));
  }
  res.json(ok(null, '注册成功'));
});

// ---------- questions ----------

app.get('/api/student/question/base/order', (_req, res) => {
  res.json(ok(getQuestionOrder()));
});

app.post('/api/student/question/concrete', (req, res) => {
  const { qid } = req.body;
  const data = getConcreteQuestion(qid);
  if (!data) {
    return res.json(fail('题目不存在'));
  }
  res.json(ok(data));
});

app.get('/api/student/question/communication', (req, res) => {
  const { qid } = req.query;
  const data = getChatHistory(qid, 'communication');
  res.json(ok(data));
});

app.get('/api/student/question/communication/wrongAnswer', (req, res) => {
  const { qid } = req.query;
  const data = getChatHistory(qid, 'wrongAnswer');
  res.json(ok(data));
});

app.get('/api/student/chat/inspiration/history', (req, res) => {
  const { qid } = req.query;
  const data = getChatHistory(qid, 'inspiration');
  res.json(ok(data));
});

app.get('/api/student/chat/explanation/history', (req, res) => {
  const { qid } = req.query;
  const data = getChatHistory(qid, 'explanation');
  res.json(ok(data));
});

app.get('/api/student/chat/feiman/history', (req, res) => {
  const { qid } = req.query;
  const data = getChatHistory(qid, 'feiman');
  res.json(ok(data));
});

// ---------- SSE chat ----------

app.get('/api/student/question/communicationWithUser/', (req, res) => {
  handleSseChat(req, res, 'communication', 'default');
});

app.get('/api/student/question/communicationWithUser/wrongAnswer', (req, res) => {
  handleSseChat(req, res, 'wrongAnswer', 'wrong');
});

app.get('/api/student/chat/inspiration', (req, res) => {
  handleSseChat(req, res, 'inspiration', 'inspiration');
});

app.get('/api/student/chat/feiman', (req, res) => {
  handleSseChat(req, res, 'feiman', 'feiman');
});

app.get('/api/student/chat/explanation', (req, res) => {
  handleSseChat(req, res, 'explanation', 'explanation');
});

// ---------- audio (streaming POST) ----------

app.post('/api/student/chat/inspiration/audio', upload.single('audio'), (req, res) => {
  handleAudioStream(req, res, 'inspiration');
});

app.post('/api/student/question/communicationWithUser/wrongAnswer/audio', upload.single('audio'), (req, res) => {
  handleAudioStream(req, res, 'wrongAnswer');
});

app.post('/api/student/chat/feiman/audio', upload.single('audio'), (req, res) => {
  handleAudioStream(req, res, 'feiman');
});

app.post('/api/student/chat/explanation/audio', upload.single('audio'), (req, res) => {
  handleAudioStream(req, res, 'explanation');
});

// ---------- image upload (bigModel) ----------

app.post('/api/student/bigModel', upload.single('question'), (req, res) => {
  const imagePath = req.file ? `/uploads/${req.file.filename}` : '/uploads/default.svg';
  const question = addQuestionFromUpload({
    questionText: '（上传题目）请根据图片内容解答此题。',
    analysis: '这是一道通过图片上传识别的题目，AI 分析结果如下。',
    answer: '答案待 AI 识别完成后展示。',
    steps: ['识别题目内容', '分析解题思路', '给出最终答案'],
    knowledges: ['综合'],
    imagePath,
  });
  res.json(
    ok({
      basicQuestion: {
        qid: question.qid,
        questionText: question.questionText,
      },
      concreteQuestion: {
        questionAnalysis: question.questionAnalysis,
        questionAnswer: question.questionAnswer,
        questionSteps: question.questionSteps,
        knowledges: question.knowledges,
      },
    })
  );
});

app.post('/api/student/bigModel/wrongAnswer', upload.single('wrongAnswer'), (req, res) => {
  const { qid } = req.body;
  appendChat(
    qid,
    'wrongAnswer',
    '（上传错题图片）',
    '已收到你的错题图片，我来帮你分析错因并给出正确解法。'
  );
  res.json(ok(null, '错题上传成功'));
});

// ---------- position / folder ----------

app.post('/api/student/question/position', (req, res) => {
  const { qid, position } = req.body;
  if (!qid || !position) {
    return res.json(fail('参数不完整'));
  }
  savePosition(qid, position);
  res.json(ok(null, '添加成功'));
});

app.get('/api/student/question/position/details', (req, res) => {
  res.json(ok(getFolderDetails()));
});

// ---------- notes ----------

app.post('/api/student/question/getnote', (req, res) => {
  const { qid } = req.body;
  res.json(ok(getNote(qid)));
});

app.post('/api/student/question/note', (req, res) => {
  const { qid, note } = req.body;
  const saved = saveNote(qid, note || '');
  res.json(ok(saved));
});

// ---------- health ----------

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Musee API server running at http://127.0.0.1:${PORT}`);
  console.log('Demo account: username=demo, password=123456');
});
