const mineflayer = require("mineflayer")
const readline = require("readline")
const config = require('./config.json')
const fs = require('fs')
const https = require('https')

let bot_args = {
    host: config.host,
    port: config.port,
    username: config.username,
    version: config.version,
    respawn: config.respawn
}

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
})

let reconnecting = false
let wAfkInterval = null
let reportInterval = null
let startTime = null 

// Hàm tính toán thời gian đã treo máy (Uptime)
function getUptimeString() {
    if (!startTime) return "0 phút";
    const diffMs = Date.now() - startTime;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    
    if (diffHours > 0) {
        return `${diffHours} giờ ${diffMins % 60} phút`;
    }
    return `${diffMins} phút`;
}

// Hàm gửi tin nhắn tới Discord Webhook
function sendDiscordWebhook(content) {
    if (!config.webhookUrl || config.webhookUrl.trim() === "") return;

    const cleanUrl = config.webhookUrl.trim();
    const data = JSON.stringify({
        username: config.username || "Mineflayer Bot",
        content: content
    });

    const url = new URL(cleanUrl);
    const options = {
        hostname: url.hostname,
        path: url.pathname + url.search,
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(data)
        }
    };

    const req = https.request(options, (res) => {
        if (res.statusCode >= 400) {
            console.error(`[!] Discord Webhook từ chối gửi. Mã lỗi: ${res.statusCode}`);
        }
    });

    req.on('error', (error) => {
        console.error('[!] Lỗi kết nối mạng khi gửi Webhook Discord:', error);
    });

    req.write(data);
    req.end();
}

function start_bot() {
    const bot = mineflayer.createBot(bot_args)

    bot.on('login', () => {
        console.log('Logged in')

        if (config.registered == false) {
            setTimeout(() => {
                bot.chat(`/dn ${config.botPassword}`)
                config.registered = true
                console.log('[+] Đã Đăng Ký')
                fs.writeFileSync('./config.json', JSON.stringify(config, null, 4))
            }, 2000);
        } else {
            setTimeout(() => {
                bot.chat(`/dn ${config.botPassword}`)
                console.log('[+] Đã Gửi Lệnh Đăng Nhập')
            }, 2000);
        }
    })

    bot.on('spawn', () => {
    console.log("Đăng Nhập Thành Công");
    if (!startTime) startTime = Date.now(); 

    // Thông báo đăng nhập (Embed Xanh Lá)
    sendDiscordWebhook({
        embeds: [{
            title: "🟢 KẾT NỐI THÀNH CÔNG",
            description: `Tài khoản **${config.username}** đã đăng nhập vào server thành công!`,
            color: 0x2ECC71, // Màu xanh lá
            timestamp: new Date().toISOString()
        }]
    });

    // Báo cáo tự động mỗi 5 phút (300000 ms)
    clearInterval(reportInterval);
    reportInterval = setInterval(() => {
        const uptime = getUptimeString();
        const health = Math.round(bot.health || 20);
        const food = Math.round(bot.food || 20);

        // Tạo thanh trạng thái trực quan (HP & Food)
        const healthBar = "❤️".repeat(Math.ceil(health / 2)) + "🖤".repeat(10 - Math.ceil(health / 2));
        const foodBar = "🍖".repeat(Math.ceil(food / 2)) + "⚪".repeat(10 - Math.ceil(food / 2));

        const embedPayload = {
            embeds: [{
                title: "📊 BÁO CÁO TRẠNG THÁI ĐỊNH KỲ",
                color: 0x3498DB, // Màu xanh dương
                fields: [
                    { name: "👤 Tên Bot", value: `\`${config.username}\``, inline: true },
                    { name: "⏱️ Thời Gian Treo", value: `\`${uptime}\``, inline: true },
                    { name: "\u200B", value: "\u200B", inline: true }, // Khoảng trống căn hàng
                    { name: `Máu (${health}/20)`, value: healthBar, inline: false },
                    { name: `Thức Ăn (${food}/20)`, value: foodBar, inline: false }
                ],
                footer: { text: "Minecraft Auto Bot • Trạng thái hoạt động" },
                timestamp: new Date().toISOString()
            }]
        };

        console.log(`[BÁO CÁO] ${config.username} | Uptime: ${uptime} | HP: ${health} | Food: ${food}`);
        sendDiscordWebhook(embedPayload);
    }, 300000);
});


    bot.on('entityHurt', (entity) => {
        if (entity === bot.entity) {
            const uptime = getUptimeString();
            const msg = `⚠️ **[CẢNH BÁO]** **${config.username}** đang bị tấn công hoặc nhận sát thương! (Đã treo được: \`${uptime}\`)`;
            console.log(`[!] ${msg.replace(/\*\*/g, '')}`);
            sendDiscordWebhook(msg);
        }
    })

    bot.on('death', () => {
        const uptime = getUptimeString();
        console.log('im dead')
        sendDiscordWebhook(`💀 **${config.username}** đã bị tiêu diệt! (Thời gian đã sống: \`${uptime}\`) -> Đang chờ hồi sinh...`);
        
        let delay = Math.floor(Math.random() * 10000)
        console.log(`Respawning in ${delay}...`)
        setTimeout(() => {
            bot.respawn()
        }, delay);
    })

    // --- ĐÃ SỬA LỖI AN TOÀN TẠI ĐÂY ---
    bot.on('kicked', (reason) => {
        const uptime = getUptimeString();
        let reasonClean = reason;

        try {
            if (typeof reason === 'string') {
                const parsed = JSON.parse(reason);
                reasonClean = parsed.text || reason;
            } else if (typeof reason === 'object' && reason !== null) {
                reasonClean = reason.text || JSON.stringify(reason);
            }
        } catch (e) {
            reasonClean = reason;
        }

        const msg = `🛑 **[BỊ KICK]** **${config.username}** đã bị đuổi khỏi server!\n💬 Lý do: \`${reasonClean}\`\n⏱️ Tổng thời gian đã treo trước đó: \`${uptime}\``;
        console.log(msg.replace(/\*\*/g, ''));
        sendDiscordWebhook(msg);
    })

    bot.on('messagestr', (message, messagePosition) => {
        console.log(`[${message}]${messagePosition}`)
        
        const msgLower = message.toLowerCase();
        if (msgLower.includes('banned') || msgLower.includes('bị khóa tài khoản') || msgLower.includes('ban lệnh')) {
            const uptime = getUptimeString();
            sendDiscordWebhook(`🚫 **[CẢNH BÁO BAN]** Phát hiện tin nhắn nghi ngờ Bot bị BAN:\n\`${message}\`\n⏱️ Thời gian đã treo: \`${uptime}\``);
        }
    })

    // Bộ xử lý lệnh từ Terminal
    rl.removeAllListeners('line')
    rl.on('line', (line) => {
        const command = line.trim().toLowerCase();

        if (command == 'menu') {
            bot.chat('/menu')
        } else if (command.includes('afk')) {
            bot.chat(`/warp afk ${config.ownerusername}`)
        } else if (command == 'status' || command == 'report') { 
            const uptime = getUptimeString();
            const statusMsg = `📈 **[BÁO CÁO THỦ CÔNG]**\n👤 Bot: **${config.username}**\n⏱️ Thời gian đã treo: \`${uptime}\`\n❤️ Máu hiện tại: \`${Math.round(bot.health || 20)}\`\n🍖 Thức ăn: \`${Math.round(bot.food || 20)}\``;
            console.log('[+] ' + statusMsg.replace(/\*\*/g, ''));
            sendDiscordWebhook(statusMsg);
            
        } else if (command == 'wafk') {
            clearInterval(wAfkInterval)
            
            let yaw = 0;
            wAfkInterval = setInterval(() => {
                yaw += 0.5; 
                bot.look(yaw, 0, true); 
            }, 500);

            const uptime = getUptimeString();
            const msg = `🔄 **[AFK]** Đã bật AFK Quay đầu (WAFK) (Thời gian đã treo: \`${uptime}\`)`;
            console.log('[+] ' + msg.replace(/\*\*/g, ''))
            sendDiscordWebhook(msg);

        } else if (command == 'stop') {
            if (wAfkInterval) {
                clearInterval(wAfkInterval)
                wAfkInterval = null
                
                const uptime = getUptimeString();
                const msg = `⏹️ **[AFK]** Đã tắt AFK Quay đầu (WAFK) (Tổng thời gian đã treo: \`${uptime}\`)`;
                console.log('[-] ' + msg.replace(/\*\*/g, ''))
                sendDiscordWebhook(msg);
            } else {
                console.log('[!] AFK hiện đang không bật.')
            }
        } else if (command == 'exit') {
            reconnecting = false
            clearInterval(reportInterval);
            const uptime = getUptimeString();
            sendDiscordWebhook(`🔴 **${config.username}** đã chủ động thoát game. (Tổng thời gian đã treo: \`${uptime}\`)`);
            startTime = null;
            bot.quit()
        }
    })

    bot.on('windowOpen', (window) => {
        setTimeout(() => {
            bot.clickWindow(24, 0, 0)
            console.log('[+] Đang Vào KingSMP')
        }, 2653);
    })

    bot.on('end', () => {
        clearInterval(reportInterval); 
        if (reconnecting) return
        reconnecting = true
        
        const uptime = getUptimeString();
        console.log('Disconnected')
        console.log('[+] Kết Nối Lại Sau 5s')
        sendDiscordWebhook(`⚠️ **${config.username}** bị mất kết nối! (Thời gian đã treo trước đó: \`${uptime}\`). Đang tiến hành kết nối lại sau 5 giây...`);

        startTime = null; 

        setTimeout(() => {
            reconnecting = false
            start_bot()
        }, 5000)
    })
}

start_bot()