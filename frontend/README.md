# ProcureShield AI — Frontend SPA

React + TypeScript + Vite + Tailwind CSS web application for ProcureShield AI.

---

## Prerequisites
- **Node.js 18+**
- **npm 9+**

---


## Install & Vite Scripts

```bash
cd frontend
npm install

# Start local development server (http://localhost:5173)
npm run dev

# Build production bundle (dist/)
npm run build

# Preview production build locally
npm run preview
```

---

## TypeScript & Linting Checks

```bash
# TypeScript type-check
npx tsc --noEmit

# Oxlint static analysis
npm run lint
```

---

## Project Structure

```text
frontend/
├── public/
│   └── favicon.svg          # ProcureShield AI shield favicon
├── src/
│   ├── components/          # Reusable UI components
│   ├── context/             # AuthContext (JWT & session state)
│   ├── pages/               # Login, Register, Dashboard, Catalog, Shortlist, Cart, Orders, Notifications, Admin
│   ├── App.tsx              # Routing, ProtectedRoute, PublicOnlyRoute & AdminRouteGuard
│   └── main.tsx             # React entry point
├── index.html
└── package.json
```

---

## Vercel Deployment & Environment Variables

Configure the following environment variable in **Vercel → Project Settings → Environment Variables** (and in `frontend/.env` for local development):

| Variable | Example Value | Description |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `https://procureshield-ai-svd5.onrender.com/api/v1` | Base URL for the Spring Boot backend API |

> Make sure the backend's `CORS_ALLOWED_ORIGINS` variable includes your live Vercel URL (e.g., `https://procureshield-ai-dx2p.vercel.app`).