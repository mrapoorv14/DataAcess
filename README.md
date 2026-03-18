# Universal Backend Server

One endpoint for every app you build. Send **any data type** — JSON, files, VCF contacts, photos, form data, plain text, binary, XML — all accepted and stored.

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# → Open .env and set your MASTER_KEY

# 3. Start
npm start
# or for development with auto-reload:
npm run dev
```

Your server is live at **http://localhost:3000**

---

## The One Endpoint You Need

### `POST /api/receive`

Point any app at this single URL. It handles everything automatically.

| Query Param | Purpose | Example |
|-------------|---------|---------|
| `source` | Which app sent this | `?source=my-crm` |
| `tag` | Custom label | `?tag=contact` |
| `apiKey` | Auth key | `?apiKey=ubk_xxx` |

---

## Sending Data — Examples

### JSON (any app, fetch/axios)
```js
fetch('http://localhost:3000/api/receive?source=my-app&tag=user-signup', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'Alice', email: 'alice@example.com' })
});
```

### File Upload (photo, PDF, VCF, anything)
```html
<form action="http://localhost:3000/api/receive?source=contacts-app&tag=vcf" 
      method="POST" enctype="multipart/form-data">
  <input type="file" name="card" accept=".vcf,.jpg,.png,.pdf">
  <button type="submit">Upload</button>
</form>
```

```js
// Or via JavaScript
const formData = new FormData();
formData.append('photo', photoFile);
formData.append('name', 'Contact Name');

fetch('http://localhost:3000/api/receive?source=my-app&tag=photo', {
  method: 'POST',
  body: formData
});
```

### VCF Contact Card (as file upload)
```bash
curl -X POST http://localhost:3000/api/receive?source=contacts&tag=vcf \
  -F "card=@contact.vcf"
```

### VCF as plain text
```bash
curl -X POST http://localhost:3000/api/receive?source=contacts&tag=vcf \
  -H "Content-Type: text/vcard" \
  --data-binary @contact.vcf
```

### Plain Text
```bash
curl -X POST http://localhost:3000/api/receive \
  -H "Content-Type: text/plain" \
  -d "Some raw text data"
```

### Form Data (HTML forms)
```html
<form action="http://localhost:3000/api/receive?source=website" method="POST">
  <input name="email" type="email">
  <textarea name="message"></textarea>
  <button>Submit</button>
</form>
```

### Multiple Files + Fields
```js
const fd = new FormData();
fd.append('photo', photoFile);
fd.append('attachment', pdfFile);
fd.append('name', 'Alice');
fd.append('note', 'VIP customer');

fetch('http://localhost:3000/api/receive?source=crm', {
  method: 'POST', body: fd
});
```

---

## All Endpoints

| Method | URL | Auth | Description |
|--------|-----|------|-------------|
| `POST` | `/api/receive` | Optional | **Send any data** |
| `GET` | `/api/receive/:id` | Optional | Get one entry |
| `GET` | `/api/data` | ✅ Required | List all entries |
| `DELETE` | `/api/data/:id` | ✅ Required | Delete an entry |
| `GET` | `/api/files/:fileId` | ✅ Required | Download a file |
| `GET` | `/api/stats` | ✅ Required | Usage statistics |
| `GET` | `/api/keys` | ✅ Required | List API keys |
| `POST` | `/api/keys` | ✅ Required | Create API key |
| `DELETE` | `/api/keys/:key` | ✅ Required | Revoke API key |
| `GET` | `/health` | ❌ None | Health check |

---

## Authentication

Three ways to pass your key — pick whichever fits your app:

```
Authorization: Bearer your-key-here      ← HTTP header (recommended)
x-api-key: your-key-here                 ← Alternative header
?apiKey=your-key-here                    ← Query param
```

### Create API Keys

```bash
# Using master key
curl -X POST http://localhost:3000/api/keys \
  -H "Authorization: Bearer your-master-key" \
  -H "Content-Type: application/json" \
  -d '{"label": "my-mobile-app"}'
```

---

## Listing & Filtering Stored Data

```bash
# All entries
GET /api/data

# Filter by source app
GET /api/data?source=my-crm

# Filter by tag
GET /api/data?tag=vcf

# Paginate
GET /api/data?page=2&limit=20

# By date range
GET /api/data?from=2024-01-01&to=2024-12-31
```

---

## Deploying to Production

### Railway / Render / Fly.io (recommended)
1. Push this folder to a GitHub repo
2. Connect to Railway/Render/Fly
3. Set environment variables (especially `MASTER_KEY`)
4. Deploy — you get a public URL like `https://your-app.railway.app`

### Docker
```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
```

### VPS / Ubuntu
```bash
npm install -g pm2
pm2 start server.js --name universal-backend
pm2 save && pm2 startup
```

---

## Data Storage

- **Metadata** stored in SQLite (`storage/universal.db`)
- **Files** stored on disk in `storage/uploads/YYYY/MM/DD/`
- SQLite is zero-config and runs anywhere — no external database needed

---

## What Gets Stored

Every received request stores:
- `id` — unique UUID
- `source` — which app sent it
- `tag` — your label
- `data_type` — `json` | `file` | `form` | `text` | `binary`
- `content_type` — exact MIME type
- `payload` — the data (as JSON string, or base64 for binary)
- `ip` — sender IP
- `created_at` — timestamp
- File records (if files were uploaded): name, MIME, size, path
