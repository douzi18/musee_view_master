import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, 'data.json');

const BASE_URL = 'http://127.0.0.1:8080';

const DEFAULT_DATA = {
  users: [
    { username: 'demo', password: '123456', email: 'demo@musee.com', sid: 'sid-demo-001' },
  ],
  questions: [
    {
      qid: 'q-001',
      path: `${BASE_URL}/uploads/sample-1.svg`,
      order: 1,
      questionText: '已知函数 $f(x) = x^2 - 2x + 1$，求 $f(x)$ 的最小值。',
      questionAnswer: '最小值为 $0$，当 $x = 1$ 时取得。',
      questionAnalysis: '配方得 $f(x)=(x-1)^2$，故最小值为 $0$。',
      questionSteps: ['将 $f(x)$ 配方：$f(x)=(x-1)^2$', '二次函数顶点式最小值为 $0$', ''],
      knowledges: ['二次函数', '配方法'],
    },
    {
      qid: 'q-002',
      path: `${BASE_URL}/uploads/sample-2.svg`,
      order: 2,
      questionText: '解方程：$2x + 3 = 7$',
      questionAnswer: '$x = 2$',
      questionAnalysis: '移项后得 $2x = 4$，故 $x = 2$。',
      questionSteps: ['移项：$2x = 7 - 3 = 4$', '两边除以 2：$x = 2$', ''],
      knowledges: ['一元一次方程'],
    },
    {
      qid: 'q-003',
      path: `${BASE_URL}/uploads/sample-3.svg`,
      order: 3,
      questionText: '计算 $\\sin 30° + \\cos 60°$ 的值。',
      questionAnswer: '$1$',
      questionAnalysis: '$\\sin 30° = 0.5$，$\\cos 60° = 0.5$，相加得 $1$。',
      questionSteps: ['$\\sin 30° = 0.5$', '$\\cos 60° = 0.5$', '相加得 $1$'],
      knowledges: ['三角函数', '特殊角'],
    },
    {
      qid: 'q-004',
      path: `${BASE_URL}/uploads/sample-4.svg`,
      order: 4,
      questionText: '求等差数列 $1, 3, 5, \\ldots$ 的第 10 项。',
      questionAnswer: '$19$',
      questionAnalysis: '首项 $a_1=1$，公差 $d=2$，$a_{10}=1+9\\times2=19$。',
      questionSteps: ['确定 $a_1=1$，$d=2$', '代入 $a_n=a_1+(n-1)d$', '得 $a_{10}=19$'],
      knowledges: ['等差数列'],
    },
  ],
  chats: {},
  notes: {},
  positions: {},
  folderDetails: [
    { classification: '数学/代数/方程', count: 12 },
    { classification: '数学/函数/二次函数', count: 8 },
    { classification: '数学/三角函数', count: 5 },
  ],
};

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    }
  } catch {
    // fall through to default
  }
  return structuredClone(DEFAULT_DATA);
}

let db = loadData();

function saveData() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

export function ok(data, msg = 'success') {
  return { status: 1, msg, data };
}

export function fail(msg = 'error') {
  return { status: 0, msg };
}

export function findUser(username) {
  return db.users.find((u) => u.username === username);
}

export function registerUser({ username, email, password }) {
  if (findUser(username)) {
    return { success: false, msg: '用户名已存在' };
  }
  const user = {
    username,
    email,
    password,
    sid: `sid-${uuidv4().slice(0, 8)}`,
  };
  db.users.push(user);
  saveData();
  return { success: true };
}

export function loginUser(username, password) {
  const user = findUser(username);
  if (!user || user.password !== password) {
    return { success: false, msg: '用户名或密码错误' };
  }
  return { success: true, sid: user.sid, token: `token-${uuidv4().slice(0, 12)}` };
}

export function getQuestionOrder() {
  return db.questions
    .sort((a, b) => a.order - b.order)
    .map(({ qid, path }) => ({ qid, path }));
}

export function getConcreteQuestion(qid) {
  const q = db.questions.find((item) => item.qid === qid);
  if (!q) return null;
  return {
    questionText: q.questionText,
    questionAnswer: q.questionAnswer,
    questionAnalysis: q.questionAnalysis,
    questionSteps: q.questionSteps,
    knowledges: q.knowledges,
  };
}

export function getChatKey(qid, type) {
  return `${qid}::${type}`;
}

export function getChatHistory(qid, type) {
  const key = getChatKey(qid, type);
  const history = db.chats[key];
  if (!history || history.length === 0) return undefined;
  return { wenxinChatHistory: history };
}

export function appendChat(qid, type, userMsg, assistantMsg) {
  const key = getChatKey(qid, type);
  if (!db.chats[key]) db.chats[key] = [];
  db.chats[key].push({ user: userMsg, assistant: assistantMsg });
  saveData();
}

export function getNote(qid) {
  return db.notes[qid] || '';
}

export function saveNote(qid, note) {
  db.notes[qid] = note;
  saveData();
  return note;
}

export function addQuestionFromUpload({ questionText, analysis, answer, steps, knowledges, imagePath }) {
  const qid = `q-${uuidv4().slice(0, 8)}`;
  const order = db.questions.length + 1;
  const fullPath = imagePath?.startsWith('http') ? imagePath : `${BASE_URL}${imagePath || '/uploads/default.svg'}`;
  const question = {
    qid,
    path: fullPath,
    order,
    questionText,
    questionAnswer: answer,
    questionAnalysis: analysis,
    questionSteps: steps,
    knowledges,
  };
  db.questions.unshift(question);
  saveData();
  return question;
}

export function savePosition(qid, position) {
  db.positions[qid] = position;
  saveData();
}

export function getFolderDetails() {
  return db.folderDetails;
}

export { db, saveData, BASE_URL };
