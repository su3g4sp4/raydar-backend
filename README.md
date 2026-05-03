# Raydar.AI backend services

Backend orchestration for [raydar.cloud](https://raydar.cloud).

## Services

| Service | Port | Purpose |
|---|---|---|
| `photo-host` | 3003 | Ephemeral image hosting (uploads from raydar.cloud → URL for n8n) |
| `scraper` | 3002 | Taobao/Tmall product page scraper (Puppeteer + cookies) |
| `text-server` | 3001 | HTML → PNG renderer with Google Fonts (Noto Sans TC) |
| `n8n` | 5678 | Workflow engine (image generation pipeline) |

## Deployment

This repo deploys to [Render](https://render.com) via Blueprint (`render.yaml`).

The raydar.cloud Vercel deployment reads service URLs from env vars:

```
N8N_WEBHOOK_URL=https://raydar-n8n.onrender.com/webhook/gpt-image-gen
TAOBAO_SCRAPER_URL=https://raydar-scraper.onrender.com/scrape
PHOTO_UPLOAD_URL=https://raydar-photo-host.onrender.com/upload
TEXT_SERVER_URL=https://raydar-text-server.onrender.com
```
