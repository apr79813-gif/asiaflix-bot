const express = require('express');
const fs = require('fs');
const path = require('path');
const fetch = global.fetch || require('node-fetch');
const app = express();

app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.sendStatus(200);
    next();
});
app.use(express.json({ limit: '15mb' }));

// 🤖 VERIFIED ACTIVE BOT TOKENS
const BOT_TOKENS = [
    '8967050529:AAFnXQG_sH5YqkxJBUkPzkqDkMeUc2kLUVA', // @asiaflix_request_bot (Active Token)
    '9127939787:AAGexqX9HoO0IQUIz1IeuA2rK4kX5-Z2WAw', // @AsiaFlixAgentBot (Active Token)
    '8967050529:AAEiUn-dZtsuUrwomsOYyD0fsMc6fjZWzSs'  // Backup Token
];

// 🎯 EXACT GROUP & CHANNEL IDS
const STREAM_GROUP_ID = '-1005623977250';   // AsiaFlix Prime (Stream Group)
const MAIN_CHANNEL_ID = '-1003730319875';   // AsiaFlix Prime | Official (Main Channel)
const SUPPORT_GROUP_ID = '-1004303101631';  // AsiaFlix Support (Help & Support Group)
const STREAM_TARGETS = [STREAM_GROUP_ID, MAIN_CHANNEL_ID, '@aisaflixprime'];

// 📊 GOOGLE SHEET DIRECT CSV LINK
const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/1uz-4QI_K5VGhWeqgx32jZnZffaB0oTGCpbS9hmxEN8U/export?format=csv';

const STATE_FILE = path.join(__dirname, 'posted_streams_final.json');
let postedStreamKeys = new Set();
let isBaselineLoaded = false;

try {
    if (fs.existsSync(STATE_FILE)) {
        const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
        if (Array.isArray(saved) && saved.length > 0) {
            postedStreamKeys = new Set(saved);
            isBaselineLoaded = true;
        }
    }
} catch (e) {}

function saveState() {
    try {
        fs.writeFileSync(STATE_FILE, JSON.stringify(Array.from(postedStreamKeys)), 'utf8');
    } catch (e) {}
}

async function sendTelegram(method, payload) {
    let lastError = null;
    for (const token of BOT_TOKENS) {
        try {
            const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data && data.ok) return data;
            lastError = data;
        } catch (err) {
            lastError = { ok: false, error: err.message };
        }
    }
    return lastError;
}

function parseCSV(csvText) {
    const rows = [];
    let row = [], current = '', inQuotes = false;
    for (let i = 0; i < csvText.length; i++) {
        const c = csvText[i], next = csvText[i + 1];
        if (inQuotes) {
            if (c === '"' && next === '"') { current += '"'; i++; }
            else if (c === '"') inQuotes = false;
            else current += c;
        } else {
            if (c === '"') inQuotes = true;
            else if (c === ',') { row.push(current.trim()); current = ''; }
            else if (c === '\n' || (c === '\r' && next === '\n')) {
                if (c === '\r') i++;
                row.push(current.trim()); rows.push(row); row = []; current = '';
            } else current += c;
        }
    }
    if (current.length > 0 || row.length > 0) { row.push(current.trim()); rows.push(row); }
    return rows;
}

function extractStreams(rowObj) {
    const getCol = (...names) => {
        for (const k of Object.keys(rowObj)) {
            const norm = k.toLowerCase().trim();
            if (names.some(n => norm.includes(n.toLowerCase())) && rowObj[k]) return rowObj[k].trim();
        }
        return '';
    };
    const title = getCol('title', 'name', 'series', 'drama');
    if (!title) return null;

    const year = getCol('year', 'release') || '2026';
    const genre = getCol('genre', 'category') || 'K-Drama • Romance, Drama';
    const cast = getCol('cast', 'actor') || '';
    const synopsis = getCol('synopsis', 'story', 'description') || '';
    const totalEps = parseInt(getCol('total', 'episodes'), 10) || 16;
    const typeCol = getCol('type').toLowerCase();

    const rawThumb = getCol('thumb', 'hero banner', 'banner', 'poster');
    const thumbMatch = rawThumb.match(/https?:\/\/[^\s|,\n]+/i);
    const thumbnailUrl = thumbMatch ? thumbMatch[0] : '';

    const epMap = new Map();
    const scan = (text, label) => {
        if (!text || /coming\s*soon/i.test(text)) return;
        for (const line of text.split(/[\n|]+/)) {
            if (/^\s*AFM\d+/i.test(line)) continue;
            const u = line.match(/https?:\/\/[^\s]+/i);
            if (!u) continue;
            const epM = line.match(/(?:Ep|Es|Episode|FD|HD|OR)\s*[-=]?\s*(\d+)/i);
            const isMovie = /movie|full/i.test(line) || typeCol.includes('movie');
            const epNum = epM ? parseInt(epM[1], 10) : 1;
            const epKey = epM ? `EP_${epNum}` : (isMovie ? 'FULL_MOVIE' : 'EP_1');
            if (!epMap.has(epKey)) {
                epMap.set(epKey, {
                    epKey, epNum, isMovie,
                    isFinal: !isMovie && totalEps > 1 && epNum === totalEps,
                    tracks: new Set([label])
                });
            } else {
                epMap.get(epKey).tracks.add(label);
            }
        }
    };

    scan(getCol('telegram 1', 'hindi dub'), 'हिन्दी (STUDIO-DUBBED DD5.1)');
    scan(getCol('telegram 2', 'fan dub'), 'हिन्दी (FAN-DUBBED DD5.1)');
    scan(getCol('audio'), 'हिन्दी (FAN-DUBBED AUDIO)');
    scan(getCol('telegram 3', 'original'), 'Original (ORG 5.1 + Subtitles)');

    if (epMap.size === 0) return null;
    return { title, year, genre, cast, synopsis, thumbnailUrl, episodes: Array.from(epMap.values()) };
}

async function broadcastStreamRelease(series, epInfo) {
    const slug = series.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const watchUrl = `https://asiaflixprime.pages.dev/?series=${encodeURIComponent(slug)}&ep=${epInfo.epNum}`;
    const installUrl = `https://asiaflixprime.pages.dev/install`;

    const epDisplay = epInfo.isMovie
        ? 'Full Movie (1080p HD)'
        : epInfo.isFinal
            ? `Episode ${String(epInfo.epNum).padStart(2, '0')} (🔥 FINAL EPISODE)`
            : `Episode ${String(epInfo.epNum).padStart(2, '0')}`;

    const cleanStory = (series.synopsis || `${series.title} (${series.year}) is a ${series.genre} series.`)
        .replace(/https?:\/\/[^\s]+/g, '').slice(0, 170).trim();

    const caption = [
        `🔝 <b>${series.title} (${series.year})</b> — ${cleanStory} Now streaming on <b>AsiaFlix Prime</b> 🌕`,
        ``,
        `🔥 <b>Update On AsiaFlix Prime !!</b>`,
        ``,
        `🏡 <b>Series Details:</b>`,
        `🎥 <b>Title:</b> ${series.title}`,
        `⚪ <b>Season:</b> 01`,
        `⏹️ <b>Episode:</b> ${epDisplay}`,
        `🔊 <b>Languages:</b> ${Array.from(epInfo.tracks).join(' + ')}`,
        `💿 <b>Quality :</b> 1080p FHD WEB-DL x264`,
        ``,
        `⏹️ <b>CLICK TO WATCH IN APP & DOWNLOAD 📁</b>`,
        `🔗 <b>Link :-</b> <a href="${watchUrl}">⚡ ${epDisplay} + Online App Player Added & Download ⚡</a>`,
        `📲 <b>Install Official App :-</b> <a href="${installUrl}">Click Here to Install App</a>`,
        `✔️ <b>Channel Name _</b> <a href="https://t.me/aisaflixprime">AsiaFlix Prime</a>`,
        `⚡━━━━━━━━━━━━━━━━━━━━⚡`
    ].join('\n');

    const replyMarkup = {
        inline_keyboard: [
            [{ text: `▶️ Watch ${epDisplay} in App`, url: watchUrl }],
            [
                { text: '📲 Install Official App', url: installUrl },
                { text: '✈️ Join VIP Group', url: 'https://t.me/+kdsMdfdfnSA1Zjll' }
            ]
        ]
    };

    const delivered = new Set();
    const results = [];

    for (const chatId of STREAM_TARGETS) {
        let sent = null;
        if (series.thumbnailUrl) {
            const proxyThumb = `https://wsrv.nl/?url=${encodeURIComponent(series.thumbnailUrl)}&w=1280&h=720&fit=cover&output=jpg`;
            sent = await sendTelegram('sendPhoto', {
                chat_id: chatId, photo: proxyThumb, caption, parse_mode: 'HTML', reply_markup: replyMarkup
            });
            if (!sent || !sent.ok) {
                sent = await sendTelegram('sendPhoto', {
                    chat_id: chatId, photo: series.thumbnailUrl, caption, parse_mode: 'HTML', reply_markup: replyMarkup
                });
            }
        }
        if (!sent || !sent.ok) {
            sent = await sendTelegram('sendMessage', {
                chat_id: chatId, text: caption, parse_mode: 'HTML', reply_markup: replyMarkup
            });
        }
        if (sent && sent.ok && sent.result?.chat?.id) {
            const actualId = String(sent.result.chat.id);
            if (delivered.has(actualId)) continue;
            delivered.add(actualId);
        }
        results.push({ chatId, ok: Boolean(sent?.ok) });
    }
    return results;
}

async function syncSheet(forceTestLatest = false) {
    try {
        const res = await fetch(SHEET_CSV_URL);
        const csv = await res.text();
        const rows = parseCSV(csv);
        if (rows.length < 2) return { ok: false };
        const headers = rows[0];
        const list = [];
        for (let i = 1; i < rows.length; i++) {
            const obj = {};
            headers.forEach((h, idx) => { obj[h || `c_${idx}`] = rows[i][idx] || ''; });
            const item = extractStreams(obj);
            if (item) list.push(item);
        }

        if (forceTestLatest && list.length > 0) {
            const s = list[list.length - 1];
            const ep = s.episodes[s.episodes.length - 1];
            const out = await broadcastStreamRelease(s, ep);
            return { ok: true, testedSeries: s.title, out };
        }

        if (!isBaselineLoaded) {
            for (const s of list) for (const ep of s.episodes) postedStreamKeys.add(`${s.title}__${ep.epKey}`);
            isBaselineLoaded = true;
            saveState();
            return { ok: true, baselineCount: postedStreamKeys.size };
        }

        const posted = [];
        for (const s of list) {
            for (const ep of s.episodes) {
                const key = `${s.title}__${ep.epKey}`;
                if (!postedStreamKeys.has(key)) {
                    postedStreamKeys.add(key);
                    saveState();
                    await broadcastStreamRelease(s, ep);
                    posted.push(key);
                }
            }
        }
        return { ok: true, posted };
    } catch (e) {
        return { ok: false, error: e.message };
    }
}

setInterval(() => syncSheet(false), 45 * 1000);
syncSheet(false);

app.get('/', (req, res) => res.send('AsiaFlix Dual-Bot Server Active! 🌸'));
app.get('/test-latest', async (req, res) => res.json(await syncSheet(true)));
app.get('/sync-now', async (req, res) => res.json(await syncSheet(false)));

app.post('/announce-stream', async (req, res) => {
    const { title, year, genre, cast, synopsis, episodeLabel, audioLabel, thumbnailUrl } = req.body || {};
    const s = { title: title || 'New Series', year: year || '2026', genre: genre || 'K-Drama', cast, synopsis, thumbnailUrl };
    const ep = {
        epKey: episodeLabel || 'EP_1', epNum: 1,
        isMovie: /movie/i.test(episodeLabel || ''),
        isFinal: /final/i.test(episodeLabel || ''),
        tracks: new Set([audioLabel || 'हिन्दी (STUDIO / FAN-DUBBED DD5.1) + Original'])
    };
    res.json(await broadcastStreamRelease(s, ep));
});

app.post('*', async (req, res) => {
    try {
        const msg = req.body?.message;
        if (!msg || msg.new_chat_members || msg.left_chat_member || msg.group_chat_created || msg.pinned_message || !msg.text || !msg.text.trim()) {
            return res.status(200).send('OK');
        }
        const chatId = msg.chat.id.toString();
        const text = msg.text.trim();
        const userName = msg.from?.first_name || 'User';

        if (chatId === STREAM_GROUP_ID || chatId === MAIN_CHANNEL_ID || (msg.chat.type !== 'private' && chatId !== SUPPORT_GROUP_ID)) {
            return res.status(200).send('OK');
        }

        if (chatId === SUPPORT_GROUP_ID && msg.reply_to_message) {
            const match = (msg.reply_to_message.text || '').match(/User ID:\s*([-\d]+)/);
            if (match && match[1]) {
                await sendTelegram('sendMessage', {
                    chat_id: match[1], text: `<b>Admin 🛡️:</b>\n\n${text}`, parse_mode: 'HTML'
                });
            }
        } else if (msg.chat.type === 'private') {
            if (text === '/start') {
                await sendTelegram('sendMessage', {
                    chat_id: chatId, text: 'Namaste! AsiaFlix Request Bot par aapka swagat hai. Apni movie ya series ka naam yahan bhejiye! 🍿'
                });
            } else {
                await sendTelegram('sendMessage', {
                    chat_id: SUPPORT_GROUP_ID,
                    text: `📩 <b>New Request!</b>\n\n👤 <b>Name:</b> ${userName}\n🆔 <b>User ID:</b> ${chatId}\n💬 <b>Request:</b> "${text}"`,
                    parse_mode: 'HTML'
                });
                await sendTelegram('sendMessage', {
                    chat_id: chatId, text: 'Request sent! 🌸\nAsiaFlix Prime 🚀'
                });
            }
        }
    } catch (e) {}
    res.status(200).send('OK');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on ${PORT}`));
