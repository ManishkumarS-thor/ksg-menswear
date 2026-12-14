# KSG Menswear Backend

Self-contained Windows PowerShell REST API + JSON database + static file server located inside `ts-shirt-business/backend/`.

## How to Start
Double-click `start-backend.bat` (or run `powershell -NoProfile -ExecutionPolicy Bypass -File backend\server.ps1`), then open http://localhost:8765/ in your browser.

## API Endpoints
- `GET /api/health` — Backend health check
- `GET /api/products` — Load catalog products from `backend/data/products.json`
- `GET /api/reviews` & `POST /api/reviews` — Read and save customer reviews (`backend/data/reviews.json`)
- `POST /api/auth/register` — Create account with salted PBKDF2 password hash (`backend/data/accounts.json`)
- `POST /api/auth/login` — Sign in and issue session token (`backend/data/sessions.json`)
- `GET /api/auth/me` & `PUT /api/auth/profile` & `POST /api/auth/logout` — Authenticated profile & session management
- `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` — Server-side OTP reset flow
- `POST /api/orders` & `GET /api/orders` — Server-verified checkout orders (`backend/data/orders.json`) and Custom Studio DTF artwork saving (`backend/uploads/`)
- `POST /api/quotes` — Save bulk quote requests (`backend/data/quotes.json`)
