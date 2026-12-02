const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();

// CORS Headers taaki website aur admin panel seedha connect ho sakein
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.sendStatus(200);
    next();
});
app.use(express.json({ limit: '15mb' }));

// 🤖 SINGLE BOT & GROUP CONFIGURATION
const BOT_TOKEN = process.env.BOT_TOKEN ? process.env.BOT_TOKEN.trim() : '8967050529:AAFnXQG_sH5YqkxJBUkPzkqDkMeUc2kLUVA';
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID ? process.env.ADMIN_CHAT_ID.trim() : '-1004303101631';   // Support & Request Group
const STREAM_CHAT_ID = process.env.STREAM_CHAT_ID ? process.env.STREAM_CHAT_ID.trim() : '-1005623977250'; // AsiaFlix Prime Stream Group

// 📊 AAPKI GOOGLE SHEET KA DIRECT CSV EXPORT LINK
const SHEET_EDIT_URL = 'https://docs.google.com/spreadsheets/d/1uz-4QI_K5VGhWeqgx32jZnZffaB0oTGCpbS9hmxEN8U/edit?usp=sharing';
const SHEET_CSV_URL = SHEET_EDIT_URL.replace(/\/edit.*$/, '/export?format=csv');

const STATE_FILE = path.join(__dirname, 'posted_streams.json');
let postedStreamKeys = new Set();
let isBaselineLoaded = false;

// Load saved state if available
try {
    if (fs.existsSync(STATE_FILE)) {
        const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
        if (Array.isArray(saved)) {
            postedStreamKeys = new Set(saved);
            isBaselineLoaded = postedStreamKeys.size > 0;
        }
    }
} catch (e) {
    console.warn('State file init:', e.message);
}

function savePostedState() {
    try {
        fs.writeFileSync(STATE_FILE, JSON.stringify(Array.from(postedStreamKeys)), 'utf8');
    } catch (e) {
        console.warn('Could not write state file:', e.message);
    }
}

// 📤 TELEGRAM SENDER HELPERS
async function sendTelegram(method, payload) {
    try {
        const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        return await res.json();
    } catch (err) {
        console.error(`❌ Telegram ${method} Error:`, err);
        return { ok: false, error: String(err) };
    }
}

// 📑 CSV PARSER FOR GOOGLE SHEET
function parseCSV(csvText) {
    const rows = [];
    let row = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < csvText.length; i++) {
        const char = csvText[i];
        const next = csvText[i + 1];

        if (inQuotes) {
            if (char === '"' && next === '"') {
                current += '"';
                i++;
            } else if (char === '"') {
                inQuotes = false;
            } else {
                current += char;
            }
        } else {
            if (char === '"') {
                inQuotes = true;
            } else if (char === ',') {
                row.push(current.trim());
                current = '';
            } else if (char === '\n' || (char === '\r' && next === '\n')) {
                if (char === '\r') i++;
                row.push(current.trim());
                rows.push(row);
                row = [];
                current = '';
            } else {
                current += char;
            }
        }
    }
    if (current.length > 0 || row.length > 0) {
        row.push(current.trim());
        rows.push(row);
    }
    return rows;
}

// 🔍 EXTRACT PLAYABLE EPISODES FROM SHEET ROW
function extractPlayableStreamsFromRow(rowObj) {
    const getCol = (...names) => {
        for (const key of Object.keys(rowObj)) {
            const norm = key.toLowerCase().trim();
            if (names.some(n => norm.includes(n.toLowerCase()))) {
                if (rowObj[key]) return rowObj[key].trim();
            }
        }
        return '';
    };

    const title = getCol('title', 'name', 'series', 'drama');
    if (!title) return null;

    const year = getCol('year', 'release') || '2026';
    const genre = getCol('genre', 'category') || 'K-Drama • Romance, Drama';
    const cast = getCol('cast', 'actor', 'starring') || '';
    const synopsis = getCol('synopsis', 'story', 'description', 'plot') || '';
    const totalEpsRaw = parseInt(getCol('total', 'episodes'), 10) || 16;
    const typeCol = getCol('type', 'format').toLowerCase();

    // 16:9 Thumbnail Priority (Never vertical poster if thumbnail exists)
    const rawThumbCell = getCol('thumb', 'hero banner', 'banner', 'poster');
    const cleanThumbMatch = rawThumbCell.match(/https?:\/\/[^\s|,\n]+/i);
    const thumbnailUrl = cleanThumbMatch ? cleanThumbMatch[0] : '';

    const hindiDubCell = getCol('telegram 1', 'hindi dub');
    const fanDubCell = getCol('telegram 2', 'fan dub');
    const origCell = getCol('telegram 3', 'original');
    const audioCell = getCol('audio');

    const episodesMap = new Map();

    const scanCell = (cellText, trackLabel, badgeCode) => {
        if (!cellText || /coming\s*soon/i.test(cellText)) return;
        const lines = cellText.split(/[\n|]+/);
        for (const line of lines) {
            const urlMatch = line.match(/https?:\/\/[^\s]+/i);
            if (!urlMatch) continue;
            const url = urlMatch[0];

            // Ignore AFM music links in episode stream announcements
            if (/^\s*AFM\d+/i.test(line)) continue;

            const epMatch = line.match(/(?:Ep|Es|Episode|FD|HD|OR)\s*[-=]?\s*(\d+)/i);
            const isMovie = /movie|full/i.test(line) || typeCol.includes('movie');
            const epKey = epMatch ? `EP_${parseInt(epMatch[1], 10)}` : (isMovie ? 'FULL_MOVIE' : 'EP_1');
            const epNum = epMatch ? parseInt(epMatch[1], 10) : 1;

            if (!episodesMap.has(epKey)) {
                episodesMap.set(epKey, {
                    epKey,
                    epNum,
                    isMovie,
                    isFinal: !isMovie && totalEpsRaw > 1 && epNum === totalEpsRaw,
                    tracks: new Set([trackLabel]),
                    badgeCode,
                    sampleUrl: url
                });
            } else {
                episodesMap.get(epKey).tracks.add(trackLabel);
            }
        }
    };

    scanCell(hindiDubCell, 'हिन्दी (STUDIO-DUBBED DD5.1)', 'HINDI DUBBED');
    scanCell(fanDubCell, 'हिन्दी (FAN-DUBBED DD5.1)', 'HINDI FAN DUB');
    scanCell(audioCell, 'हिन्दी (FAN-DUBBED AUDIO)', 'HINDI FAN DUB');
    scanCell(origCell, 'Original (ORG 5.1 + Subtitles)', 'ORIGINAL • SUB');

    if (episodesMap.size === 0) return null;

    return {
        title,
        year,
        genre,
        cast,
        synopsis,
        thumbnailUrl,
        episodes: Array.from(episodesMap.values())
    };
}

// 🚀 SEND VEGAMOVIES-STYLE STREAM RELEASE POST TO @aisaflixprime (-1005623977250)
async function postStreamReleaseToGroup(series, epInfo, targetChat = STREAM_CHAT_ID) {
    const slug = series.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const watchUrl = `https://asiaflixprime.pages.dev/?app_mode=1&series=${encodeURIComponent(slug)}&ep=${epInfo.epNum}`;
    const installUrl = `https://asiaflixprime.pages.dev/install`;

    const epDisplay = epInfo.isMovie
        ? 'Full Movie (1080p HD)'
        : epInfo.isFinal
            ? `Episode ${String(epInfo.epNum).padStart(2, '0')} (🔥 FINAL EPISODE)`
            : `Episode ${String(epInfo.epNum).padStart(2, '0')}`;

    const shortStory = series.synopsis
        ? series.synopsis.replace(/https?:\/\/[^\s]+/g, '').slice(0, 175).trim() + (series.synopsis.length > 175 ? '...' : '')
        : `${series.title} (${series.year}) is a ${series.genre} release featuring ${series.cast || 'top Asian stars'}.`;

    const audioList = Array.from(epInfo.tracks).join(' + ');

    const caption = [
        `🔝 <b>${series.title} (${series.year})</b> — ${shortStory} Now streaming on <b>AsiaFlix Prime</b> 🌕`,
        ``,
        `🔥 <b>Update On AsiaFlix Prime !!</b>`,
        ``,
        `🏡 <b>Series Details:</b>`,
        ``,
        `🎥 <b>Title:</b> ${series.title}`,
        `⚪ <b>Season:</b> 01`,
        `⏹️ <b>Episode:</b> ${epDisplay}`,
        `🔊 <b>Languages:</b> ${audioList}`,
        `💿 <b>Quality :</b> 1080p FHD WEB-DL x264`,
        ``,
        `⏹️ <b>CLICK TO WATCH IN APP & DOWNLOAD 📁</b>`,
        ``,
        `🔗 <b>Link :-</b> <a href="${watchUrl}">⚡ ${epDisplay} + Online App Player Added & Download ⚡</a>`,
        `📲 <b>Install Official App :-</b> <a href="${installUrl}">Click Here to Install AsiaFlix Prime App</a>`,
        ``,
        `✔️ <b>Channel Name _</b> <a href="https://t.me/aisaflixprime">AsiaFlix Prime</a>`,
        ``,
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

    // Resize/optimize 16:9 thumbnail via wsrv.nl CDN so Telegram always renders a crisp 16:9 banner
    if (series.thumbnailUrl) {
        const clean16x9Thumb = `https://wsrv.nl/?url=${encodeURIComponent(series.thumbnailUrl)}&w=1280&h=720&fit=cover&output=jpg`;
        const photoRes = await sendTelegram('sendPhoto', {
            chat_id: targetChat,
            photo: clean16x9Thumb,
            caption: caption,
            parse_mode: 'HTML',
            reply_markup: replyMarkup
        });
        if (photoRes && photoRes.ok) return photoRes;

        // Fallback to raw thumbnail URL if proxy URL fails
        const rawPhotoRes = await sendTelegram('sendPhoto', {
            chat_id: targetChat,
            photo: series.thumbnailUrl,
            caption: caption,
            parse_mode: 'HTML',
            reply_markup: replyMarkup
        });
        if (rawPhotoRes && rawPhotoRes.ok) return rawPhotoRes;
    }

    return await sendTelegram('sendMessage', {
        chat_id: targetChat,
        text: caption,
        parse_mode: 'HTML',
        reply_markup: replyMarkup
    });
}

// 🔄 AUTOMATIC GOOGLE SHEET SCANNER (RUNS EVERY 60 SECONDS)
async function checkGoogleSheetForNewStreams(forcePostLatest = false) {
    try {
        const res = await fetch(SHEET_CSV_URL);
        if (!res.ok) throw new Error(`Sheet HTTP ${res.status}`);
        const csvText = await res.text();
        const rows = parseCSV(csvText);
        if (rows.length < 2) return { ok: false, reason: 'Empty sheet' };

        const headers = rows[0];
        const parsedSeriesList = [];

        for (let i = 1; i < rows.length; i++) {
            const rowObj = {};
            headers.forEach((h, idx) => {
                rowObj[h || `col_${idx}`] = rows[i][idx] || '';
            });
            const extracted = extractPlayableStreamsFromRow(rowObj);
            if (extracted) parsedSeriesList.push(extracted);
        }

        // Manual test mode: post the latest playable series immediately
        if (forcePostLatest && parsedSeriesList.length > 0) {
            const latestSeries = parsedSeriesList[parsedSeriesList.length - 1];
            const latestEp = latestSeries.episodes[latestSeries.episodes.length - 1];
            const postResult = await postStreamReleaseToGroup(latestSeries, latestEp);
            return { ok: true, mode: 'forced_latest', series: latestSeries.title, episode: latestEp.epKey, telegram: postResult };
        }

        // First boot baseline: record existing streams so old episodes aren't spammed
        if (!isBaselineLoaded) {
            for (const s of parsedSeriesList) {
                for (const ep of s.episodes) {
                    postedStreamKeys.add(`${s.title}__${ep.epKey}`);
                }
            }
            isBaselineLoaded = true;
            savePostedState();
            console.log(`✅ Baseline locked with ${postedStreamKeys.size} existing playable episodes.`);
            return { ok: true, mode: 'baseline_locked', count: postedStreamKeys.size };
        }

        // Check for newly added episodes or series
        const newlyPosted = [];
        for (const s of parsedSeriesList) {
            for (const ep of s.episodes) {
                const uniqueKey = `${s.title}__${ep.epKey}`;
                if (!postedStreamKeys.has(uniqueKey)) {
                    postedStreamKeys.add(uniqueKey);
                    savePostedState();
                    console.log(`🚀 New Stream Detected in Sheet: ${uniqueKey} -> Posting to Group...`);
                    await postStreamReleaseToGroup(s, ep);
                    newlyPosted.push(uniqueKey);
                }
            }
        }

        return { ok: true, newlyPostedCount: newlyPosted.length, newlyPosted };
    } catch (err) {
        console.error('❌ Google Sheet Sync Error:', err.message);
        return { ok: false, error: err.message };
    }
}

// Start automatic background polling every 60 seconds
setInterval(() => {
    checkGoogleSheetForNewStreams(false);
}, 60 * 1000);
checkGoogleSheetForNewStreams(false);

// 🌐 ROUTES
app.get('/', (req, res) => {
    res.send(`AsiaFlix Unified Bot Server is Live! 🌸 (Tracked Episodes: ${postedStreamKeys.size})`);
});

// 1-Click Browser Trigger: Sheet ki latest series ko abhi turant Stream Group mein post karke check karein
app.get('/test-latest', async (req, res) => {
    const result = await checkGoogleSheetForNewStreams(true);
    res.json(result);
});

// 1-Click Browser Trigger: Sheet ko turant scan karein
app.get('/sync-now', async (req, res) => {
    const result = await checkGoogleSheetForNewStreams(false);
    res.json(result);
});

// Website / Admin Panel Manual Stream Post Endpoint
app.post('/announce-stream', async (req, res) => {
    const { title, year, genre, cast, synopsis, episodeLabel, audioLabel, thumbnailUrl, targetChatId } = req.body || {};
    const dummySeries = {
        title: title || 'New Release',
        year: year || '2026',
        genre: genre || 'K-Drama',
        cast: cast || '',
        synopsis: synopsis || '',
        thumbnailUrl: thumbnailUrl || ''
    };
    const dummyEp = {
        epKey: episodeLabel || 'EP_1',
        epNum: 1,
        isMovie: /movie/i.test(episodeLabel || ''),
        isFinal: /final/i.test(episodeLabel || ''),
        tracks: new Set([audioLabel || 'हिन्दी (STUDIO / FAN-DUBBED DD5.1) + Original'])
    };
    const result = await postStreamReleaseToGroup(dummySeries, dummyEp, targetChatId || STREAM_CHAT_ID);
    res.json(result);
});

// Website Request Form Endpoint
app.post('/website-request', async (req, res) => {
    const { name, userId, requestText, type } = req.body || {};
    const cleanText = (requestText || '').trim();
    if (!cleanText) return res.status(200).json({ ok: true, skipped: 'empty' });

    const result = await sendTelegram('sendMessage', {
        chat_id: ADMIN_CHAT_ID,
        text: `📩 <b>New ${type || 'Request'}!</b>\n\n👤 <b>Name:</b> ${name || 'Viewer'}\n🆔 <b>User ID:</b> ${userId || 'WebUser'}\n💬 <b>Request:</b> "${cleanText}"`,
        parse_mode: 'HTML'
    });
    res.json(result);
});

// 🤖 TELEGRAM WEBHOOK (Ignores Join/Leave 100% & Handles Support Requests)
app.post('*', async (req, res) => {
    try {
        const msg = req.body?.message;
        if (!msg) return res.status(200).send('OK');

        // Block Join, Leave, Pinned, and Empty Messages 100%
        if (
            msg.new_chat_members ||
            msg.left_chat_member ||
            msg.group_chat_created ||
            msg.pinned_message ||
            !msg.text ||
            !msg.text.trim()
        ) {
            return res.status(200).send('OK');
        }

        const chatId = msg.chat.id.toString();
        const text = msg.text.trim();
        const userName = msg.from?.first_name || 'User';

        // Never auto-reply inside Stream Group (-1005623977250) or any public group
        if (chatId === STREAM_CHAT_ID || (msg.chat.type !== 'private' && chatId !== ADMIN_CHAT_ID)) {
            return res.status(200).send('OK');
        }

        // Admin reply from Support Group (-1004303101631) to user
        if (chatId === ADMIN_CHAT_ID && msg.reply_to_message) {
            const match = (msg.reply_to_message.text || '').match(/User ID:\s*([-\d]+)/);
            if (match && match[1]) {
                await sendTelegram('sendMessage', {
                    chat_id: match[1],
                    text: `<b>Admin 🛡️:</b>\n\n${text}`,
                    parse_mode: 'HTML'
                });
            }
        }
        // User Private DM Request
        else if (msg.chat.type === 'private') {
            if (text === '/start') {
                await sendTelegram('sendMessage', {
                    chat_id: chatId,
                    text: 'Namaste! AsiaFlix Request Bot par aapka swagat hai. Apni movie ya series ka naam yahan bhejiye! 🍿'
                });
            } else {
                await sendTelegram('sendMessage', {
                    chat_id: ADMIN_CHAT_ID,
                    text: `📩 <b>New Request!</b>\n\n👤 <b>Name:</b> ${userName}\n🆔 <b>User ID:</b> ${chatId}\n💬 <b>Request:</b> "${text}"`,
                    parse_mode: 'HTML'
                });
                await sendTelegram('sendMessage', {
                    chat_id: chatId,
                    text: 'Request sent! 🌸\nAsiaFlix Prime 🚀'
                });
            }
        }
    } catch (err) {
        console.error('Webhook Error:', err);
    }
    res.status(200).send('OK');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 AsiaFlix Unified Bot & Sheet Auto-Poster running on port ${PORT}`));
