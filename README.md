# Tele Web Bot (Telegram -> AI -> Auto-Deploy Vercel)

Bot Telegram untuk membuat website sederhana (landing page, portofolio, link-in-bio, company profile, dll.) cukup dari prompt chat Telegram, menggunakan **Vercel AI SDK (Gemini)** dan langsung di-deploy otomatis ke **Vercel**.

## Fitur Utama
- `/buat <prompt>` (atau langsung kirim teks prompt) -> AI menghasilkan website HTML + Tailwind CSS + JS responsif dan langsung deploy ke Vercel.
- `/revisi <instruksi>` -> Revisi website terakhir dan langsung re-deploy ke project Vercel yang sama.
- `/status` -> Cek status konfigurasi AI & Vercel.
- **2 Mode Jalankan**:
  1. **Lokal / VPS** (`npm run dev` / `npm start`) menggunakan long-polling.
  2. **24 Jam Gratis di Vercel** menggunakan Serverless Webhook (`api/webhook.ts`).

---

## 1. Persiapan Token
Salin `.env.example` menjadi `.env`, lalu isi:

1. **`TELEGRAM_BOT_TOKEN`**
   - Buka Telegram, cari `@BotFather`, ketik `/newbot`, ikuti langkahnya, lalu salin token-nya.
2. **`GOOGLE_GENERATIVE_AI_API_KEY`** *(atau `AI_GATEWAY_API_KEY`)*
   - Buat API key gratis di [Google AI Studio](https://aistudio.google.com/apikey), atau gunakan [Vercel AI Gateway](https://vercel.com/ai-gateway).
3. **`DEPLOY_VERCEL_TOKEN`**
   - Buka [Vercel Account Tokens](https://vercel.com/account/tokens), klik **Create**, lalu salin token-nya. *(Kita pakai nama `DEPLOY_VERCEL_TOKEN` karena `VERCEL_TOKEN` dikunci oleh sistem Vercel).*
4. *(Opsional)* **`ALLOWED_TELEGRAM_IDS`**
   - Cek ID Telegram kamu lewat `@userinfobot`, lalu masukkan supaya hanya kamu yang bisa memakai bot ini.

---

## 2. Jalankan di Lokal (Langsung Coba)
```bash
npm install
npm run dev
```
Setelah muncul `Terhubung sebagai @nama_bot_kamu`, buka bot di Telegram lalu kirim:
```text
/buat Landing page coffee shop modern tema dark espresso dengan daftar menu dan tombol order WhatsApp
```

---

## 3. Jalankan 24 Jam di Vercel (Tanpa PC Nyala)
1. Push folder ini ke GitHub atau deploy langsung pakai Vercel (`npx vercel --prod`).
2. Di Vercel Dashboard -> Project -> **Settings -> Environment Variables**, tambahkan:
   - `TELEGRAM_BOT_TOKEN`
   - `GOOGLE_GENERATIVE_AI_API_KEY` (atau `AI_GATEWAY_API_KEY`)
   - `DEPLOY_VERCEL_TOKEN`
   - `ALLOWED_TELEGRAM_IDS` *(opsional)*
3. Setelah bot live (misal di `https://tele-web-bot.vercel.app`), daftarkan webhook Telegram:
   - Isi `WEBHOOK_URL=https://tele-web-bot.vercel.app` di `.env` lokal, lalu jalankan:
   ```bash
   npm run set-webhook
   ```
4. Selesai! Bot akan aktif 24 jam penuh di Vercel.
