const express = require('express');
const app = express();

// Website se seedha connection allow karne ke liye CORS headers
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.sendStatus(200);
    next();
});

app.use(express.json({ limit: '15mb' }));

// SINGLE BOT SETUP: Yahi ek bot Request aur Stream dono sambhalega
const BOT_TOKEN = process.env.BOT_TOKEN ? process.env.BOT_TOKEN.trim() : '8967050529:AAFnXQG_sH5YqkxJBUkPzkqDkMeUc2kLUVA';
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID ? process.env.ADMIN_CHAT_ID.trim() : '-1004303101631';
const STREAM_GROUP_ID = process.env.STREAM_GROUP_ID ? process.env.STREAM_GROUP_ID.trim() : '@aisaflixprime';

async function sendTelegramMessage(chatId, text, replyMarkup = null) {
    try {
        const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
        const body = {
            chat_id: chatId,
            text: text,
            parse_mode: 'HTML',
            disable_web_page_preview: false
        };
        if (replyMarkup) body.reply_markup = replyMarkup;

        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await response.json();
        console.log(`📤 Telegram Message Response (${chatId}):`, JSON.stringify(data));
        return data;
    } catch (err) {
        console.error('❌ Telegram sendMessage Error:', err);
        return { ok: false, error: String(err) };
    }
}

async function sendTelegramPhoto(chatId, photoUrl, caption, replyMarkup = null) {
    try {
        const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`;
        const body = {
            chat_id: chatId,
            photo: photoUrl,
            caption: caption,
            parse_mode: 'HTML'
        };
        if (replyMarkup) body.reply_markup = replyMarkup;

        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await response.json();
        if (!data.ok) {
            return await sendTelegramMessage(chatId, caption, replyMarkup);
        }
        return data;
    } catch (err) {
        return await sendTelegramMessage(chatId, caption, replyMarkup);
    }
}

app.get('/', (req, res) => {
    res.send('AsiaFlix Unified Bot (Requests + Stream Releases) is running live! 🌸🚀');
});

app.get('/test-group', async (req, res) => {
    const result = await sendTelegramMessage(ADMIN_CHAT_ID, '🤖 <b>AsiaFlix Unified Bot</b> is active for both Requests & Stream Releases!');
    res.send(result);
});

// 1. STREAM RELEASE ROUTE: Website/Sheet mein stream add hone par @aisaflixprime mein post karega
app.post('/announce-stream', async (req, res) => {
    try {
        const {
            title, year, genre, cast, episodeLabel, audioLabel,
            thumbnailUrl, watchUrl, installUrl, targetChatId, customCaption
        } = req.body || {};

        const chatTarget = targetChatId || STREAM_GROUP_ID;
        const appWatchLink = watchUrl || 'https://asiaflixprime.pages.dev/?app_mode=1';
        const appInstallLink = installUrl || 'https://asiaflixprime.pages.dev/install';

        const caption = customCaption || [
            `🔝 <b>${title || 'New Release'} (${year || '2026'})</b> is a ${genre || 'K-Drama'} series${cast ? ` featuring ${cast}` : ''}. Now streaming in HD on <b>AsiaFlix Prime</b> 🌕`,
            ``,
            `🔥 <b>Update On AsiaFlix Prime !!</b>`,
            ``,
            `🏡 <b>Series Details:</b>`,
            `🎥 <b>Title:</b> ${title || 'New Series'}`,
            `⚪ <b>Season:</b> 01`,
            `⏹️ <b>Episode:</b> ${episodeLabel || 'Episode 01 Added'}`,
            `🔊 <b>Languages:</b> ${audioLabel || 'हिन्दी (STUDIO / FAN-DUBBED DD5.1) + Original'}`,
            `💿 <b>Quality:</b> 1080p FHD WEB-DL x264`,
            ``,
            `⏹️ <b>CLICK TO WATCH IN APP & DOWNLOAD 📁</b>`,
            ``,
            `🔗 <b>Link :-</b> <a href="${appWatchLink}">⚡ ${episodeLabel || 'Epi 01'} + Online App Player Added & Download ⚡</a>`,
            `📲 <b>Install Official App :-</b> <a href="${appInstallLink}">Click Here to Install App</a>`,
            `✔️ <b>Channel Name _</b> <a href="https://t.me/aisaflixprime">AsiaFlix Prime</a>`,
            ``,
            `⚡━━━━━━━━━━━━━━━━━━━━⚡`
        ].join('\n');

        const replyMarkup = {
            inline_keyboard: [
                [{ text: `▶️ Watch ${episodeLabel || 'Now'} in App`, url: appWatchLink }],
                [
                    { text: '📲 Install Official App', url: appInstallLink },
                    { text: '✈️ Join VIP Group', url: 'https://t.me/+kdsMdfdfnSA1Zjll' }
                ]
            ]
        };

        const result = thumbnailUrl
            ? await sendTelegramPhoto(chatTarget, thumbnailUrl, caption, replyMarkup)
            : await sendTelegramMessage(chatTarget, caption, replyMarkup);

        res.status(200).json(result);
    } catch (err) {
        console.error('❌ /announce-stream Error:', err);
        res.status(500).json({ ok: false, error: String(err) });
    }
});

// 2. WEBSITE REQUEST ROUTE: Website se aane wali drama request/issue ko Admin Group mein bhejega
app.post('/website-request', async (req, res) => {
    try {
        const { name, userId, requestText, type } = req.body || {};
        const cleanText = (requestText || '').trim();
        if (!cleanText) {
            return res.status(200).json({ ok: true, skipped: 'empty_request' });
        }
        const msg = `📩 <b>New ${type || 'Request'}!</b>\n\n👤 <b>Name:</b> ${name || 'Viewer'}\n🆔 <b>User ID:</b> ${userId || 'WebUser'}\n💬 <b>Request:</b> "${cleanText}"`;
        const result = await sendTelegramMessage(ADMIN_CHAT_ID, msg);
        res.status(200).json(result);
    } catch (err) {
        res.status(500).json({ ok: false, error: String(err) });
    }
});

// 3. TELEGRAM WEBHOOK: Sirf Private Chat & Admin Reply handle karega (Join/Leave ignore karega)
app.post('*', async (req, res) => {
    try {
        const update = req.body;
        if (update && update.message) {
            const msg = update.message;

            // Group Join, Leave, Pinned ya bina text wale messages ko turant ignore karein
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
            const chatType = msg.chat.type;
            const text = msg.text.trim();
            const userName = msg.from?.first_name || 'User';

            // Public Stream Group (@aisaflixprime) ke andar kisi message par "Request sent!" spam na karein
            if (chatType !== 'private' && chatId !== ADMIN_CHAT_ID) {
                return res.status(200).send('OK');
            }

            // Admin Group se user ko reply
            if (chatId === ADMIN_CHAT_ID && msg.reply_to_message) {
                const repliedText = msg.reply_to_message.text || '';
                const match = repliedText.match(/User ID:\s*([-\d]+)/);
                if (match && match[1]) {
                    await sendTelegramMessage(match[1], `<b>Admin 🛡️:</b>\n\n${text}`);
                }
            }
            // Normal user ka bot ko direct private message
            else if (chatType === 'private' && chatId !== ADMIN_CHAT_ID) {
                if (text === '/start') {
                    await sendTelegramMessage(chatId, 'Namaste! AsiaFlix Request Bot par aapka swagat hai. Apni movie ya series ka naam yahan bhejiye! 🍿');
                } else {
                    await sendTelegramMessage(
                        ADMIN_CHAT_ID,
                        `📩 <b>New Request!</b>\n\n👤 <b>Name:</b> ${userName}\n🆔 <b>User ID:</b> ${chatId}\n💬 <b>Request:</b> "${text}"`
                    );
                    await sendTelegramMessage(chatId, 'Request sent! 🌸\nAsiaFlix Prime 🚀');
                }
            }
        }
    } catch (err) {
        console.error('❌ Server Error:', err);
    }

    res.status(200).send('OK');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
