const express = require('express');
const app = express();

// CORS Header taaki aapki AsiaFlix Prime Website seedha is Render Bot Server ko Stream Post bhej sake
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.sendStatus(200);
    next();
});

app.use(express.json({ limit: '15mb' }));

// Support / Request Bot Token & Private Admin Chat ID
const BOT_TOKEN = process.env.BOT_TOKEN ? process.env.BOT_TOKEN.trim() : '8967050529:AAFnXQG_sH5YqkxJBUkPzkqDkMeUc2kLUVA';
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID ? process.env.ADMIN_CHAT_ID.trim() : '-1004303101631';

// Stream Release Group (@aisaflixprime)
const STREAM_BOT_TOKEN = process.env.STREAM_BOT_TOKEN ? process.env.STREAM_BOT_TOKEN.trim() : BOT_TOKEN;
const STREAM_GROUP_ID = process.env.STREAM_GROUP_ID ? process.env.STREAM_GROUP_ID.trim() : '@aisaflixprime';

async function sendTelegramMessage(token, chatId, text, replyMarkup = null) {
    try {
        const url = `https://api.telegram.org/bot${token}/sendMessage`;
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
        return await response.json();
    } catch (err) {
        console.error('❌ Telegram sendMessage Error:', err);
        return { ok: false, error: String(err) };
    }
}

async function sendTelegramPhoto(token, chatId, photoUrl, caption, replyMarkup = null) {
    try {
        const url = `https://api.telegram.org/bot${token}/sendPhoto`;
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
            // Fallback to sendMessage if photo URL fails
            return await sendTelegramMessage(token, chatId, caption, replyMarkup);
        }
        return data;
    } catch (err) {
        return await sendTelegramMessage(token, chatId, caption, replyMarkup);
    }
}

app.get('/', (req, res) => {
    res.send('AsiaFlix Dual Bot Server (Support + Stream Broadcaster) is running live! 🌸🚀');
});

// 🎬 NEW ROUTE: Website / Google Sheet Stream Release Auto-Poster to @aisaflixprime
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
            ? await sendTelegramPhoto(STREAM_BOT_TOKEN, chatTarget, thumbnailUrl, caption, replyMarkup)
            : await sendTelegramMessage(STREAM_BOT_TOKEN, chatTarget, caption, replyMarkup);

        res.status(200).json(result);
    } catch (err) {
        console.error('❌ /announce-stream Error:', err);
        res.status(500).json({ ok: false, error: String(err) });
    }
});

// 📩 Website Request / Issue Direct Endpoint (Never sends empty Request: "")
app.post('/website-request', async (req, res) => {
    try {
        const { name, userId, requestText, type } = req.body || {};
        const cleanText = (requestText || '').trim();
        if (!cleanText) {
            return res.status(200).json({ ok: true, skipped: 'empty_request' });
        }
        const msg = `📩 <b>New ${type || 'Request'}!</b>\n\n👤 <b>Name:</b> ${name || 'Viewer'}\n🆔 <b>User ID:</b> ${userId || 'WebUser'}\n💬 <b>Request:</b> "${cleanText}"`;
        const result = await sendTelegramMessage(BOT_TOKEN, ADMIN_CHAT_ID, msg);
        res.status(200).json(result);
    } catch (err) {
        res.status(500).json({ ok: false, error: String(err) });
    }
});

// 🤖 Telegram Webhook Handler (Ignores Join/Leave & Empty Messages 100%)
app.post('*', async (req, res) => {
    try {
        const update = req.body;
        if (update && update.message) {
            const msg = update.message;

            // 1. STRICT FIX: Ignore group join, leave, pinned, or non-text service messages!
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
            const chatType = msg.chat.type; // 'private', 'group', 'supergroup', 'channel'
            const text = msg.text.trim();
            const userName = msg.from?.first_name || 'User';

            // 2. If message is inside a public/stream group (not ADMIN_CHAT_ID and not private DM), do NOT spam "Request sent!"
            if (chatType !== 'private' && chatId !== ADMIN_CHAT_ID) {
                return res.status(200).send('OK');
            }

            // 3. Admin reply from ADMIN_CHAT_ID back to user
            if (chatId === ADMIN_CHAT_ID && msg.reply_to_message) {
                const repliedText = msg.reply_to_message.text || '';
                const match = repliedText.match(/User ID:\s*([-\d]+)/);
                if (match && match[1]) {
                    await sendTelegramMessage(BOT_TOKEN, match[1], `<b>Admin 🛡️:</b>\n\n${text}`);
                }
            }
            // 4. Direct private message from a user to the Request Bot
            else if (chatType === 'private' && chatId !== ADMIN_CHAT_ID) {
                if (text === '/start') {
                    await sendTelegramMessage(BOT_TOKEN, chatId, 'Namaste! AsiaFlix Request Bot par aapka swagat hai. Apni movie ya series ka naam yahan bhejiye! 🍿');
                } else {
                    await sendTelegramMessage(
                        BOT_TOKEN,
                        ADMIN_CHAT_ID,
                        `📩 <b>New Request!</b>\n\n👤 <b>Name:</b> ${userName}\n🆔 <b>User ID:</b> ${chatId}\n💬 <b>Request:</b> "${text}"`
                    );
                    await sendTelegramMessage(BOT_TOKEN, chatId, 'Request sent! 🌸\nAsiaFlix Prime 🚀');
                }
            }
        }
    } catch (err) {
        console.error('❌ Webhook Error:', err);
    }
    res.status(200).send('OK');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
