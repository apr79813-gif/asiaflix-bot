const express = require('express');
const app = express();

app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(200);
    next();
});
app.use(express.json());

const BOT_TOKEN = '8967050529:AAFnXQG_sH5YqkxJBUkPzkqDkMeUc2kLUVA';
const ADMIN_CHAT_ID = '-1004303101631';   // Support & Request Group
const STREAM_CHAT_ID = '-1005623977250';  // AsiaFlix Prime Stream Group

async function sendTelegram(method, payload) {
    try {
        const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        return await res.json();
    } catch (err) {
        console.error('Telegram API Error:', err);
        return { ok: false, error: String(err) };
    }
}

app.get('/', (req, res) => {
    res.send('AsiaFlix Bot Server is Live! 🌸');
});

// 1-Click Test Link for Stream Group (-1005623977250)
app.get('/test-stream', async (req, res) => {
    const caption = [
        `🔝 <b>The Remarried Empress (2026)</b> is now streaming in HD on <b>AsiaFlix Prime</b> 🌕`,
        ``,
        `🔥 <b>Update On AsiaFlix Prime !!</b>`,
        ``,
        `🏡 <b>Series Details:</b>`,
        `🎥 <b>Title:</b> The Remarried Empress`,
        `⚪ <b>Season:</b> 01`,
        `⏹️ <b>Episode:</b> Episode 01 Added`,
        `🔊 <b>Languages:</b> हिन्दी (STUDIO / FAN-DUBBED DD5.1) + Original`,
        `💿 <b>Quality:</b> 1080p FHD WEB-DL x264`,
        ``,
        `⏹️ <b>CLICK TO WATCH IN APP & DOWNLOAD 📁</b>`,
        `🔗 <b>Link :-</b> <a href="https://asiaflixprime.pages.dev/?app_mode=1">⚡ Epi 01 + Online App Player Added & Download ⚡</a>`,
        `📲 <b>Install App :-</b> <a href="https://asiaflixprime.pages.dev/install">Click Here to Install</a>`,
        `✔️ <b>Channel Name _</b> <a href="https://t.me/aisaflixprime">AsiaFlix Prime</a>`,
        `⚡━━━━━━━━━━━━━━━━━━━━⚡`
    ].join('\n');

    const result = await sendTelegram('sendMessage', {
        chat_id: STREAM_CHAT_ID,
        text: caption,
        parse_mode: 'HTML'
    });
    res.json(result);
});

// Stream Post Endpoint (For Website or Sheet Trigger)
app.post('/announce-stream', async (req, res) => {
    const { title, year, genre, episodeLabel, audioLabel, thumbnailUrl, watchUrl } = req.body || {};
    const appLink = watchUrl || 'https://asiaflixprime.pages.dev/?app_mode=1';

    const caption = [
        `🔝 <b>${title || 'New Series'} (${year || '2026'})</b> — ${genre || 'K-Drama'} streaming in HD on <b>AsiaFlix Prime</b> 🌕`,
        ``,
        `🔥 <b>Update On AsiaFlix Prime !!</b>`,
        ``,
        `🏡 <b>Series Details:</b>`,
        `🎥 <b>Title:</b> ${title || 'New Release'}`,
        `⚪ <b>Season:</b> 01`,
        `⏹️ <b>Episode:</b> ${episodeLabel || 'Episode 01'}`,
        `🔊 <b>Languages:</b> ${audioLabel || 'हिन्दी (DUBBED DD5.1) + Original'}`,
        `💿 <b>Quality:</b> 1080p FHD WEB-DL x264`,
        ``,
        `⏹️ <b>CLICK TO WATCH IN APP & DOWNLOAD 📁</b>`,
        `🔗 <b>Link :-</b> <a href="${appLink}">⚡ ${episodeLabel || 'Epi 01'} + Online App Player Added & Download ⚡</a>`,
        `📲 <b>Install App :-</b> <a href="https://asiaflixprime.pages.dev/install">Click Here to Install</a>`,
        `✔️ <b>Channel Name _</b> <a href="https://t.me/aisaflixprime">AsiaFlix Prime</a>`,
        `⚡━━━━━━━━━━━━━━━━━━━━⚡`
    ].join('\n');

    if (thumbnailUrl) {
        const photoRes = await sendTelegram('sendPhoto', {
            chat_id: STREAM_CHAT_ID,
            photo: thumbnailUrl,
            caption: caption,
            parse_mode: 'HTML'
        });
        if (photoRes.ok) return res.json(photoRes);
    }

    const msgRes = await sendTelegram('sendMessage', {
        chat_id: STREAM_CHAT_ID,
        text: caption,
        parse_mode: 'HTML'
    });
    res.json(msgRes);
});

// Telegram Webhook: Sirf Real Text Requests Lega, Join/Leave Ignore Karega
app.post('*', async (req, res) => {
    try {
        const msg = req.body?.message;
        if (!msg) return res.status(200).send('OK');

        // Join, Leave, ya Empty text ko 100% block karein
        if (msg.new_chat_members || msg.left_chat_member || !msg.text || !msg.text.trim()) {
            return res.status(200).send('OK');
        }

        const chatId = msg.chat.id.toString();
        const text = msg.text.trim();
        const userName = msg.from?.first_name || 'User';

        // Stream Group (-1005623977250) mein kisi bhi message par "Request sent!" na bhejein
        if (chatId === STREAM_CHAT_ID || msg.chat.type !== 'private' && chatId !== ADMIN_CHAT_ID) {
            return res.status(200).send('OK');
        }

        // Admin Group (-1004303101631) se user ko reply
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
        // User ka private DM request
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
app.listen(PORT, () => console.log(`Bot Server running on port ${PORT}`));
