# NeuroRoute AI — Free Deployment Guide ($0/month)

Deploy the complete **NeuroRoute AI** stack for **$0/month** without a credit card:

- **Frontend (Next.js 15):** Vercel (Free Hobby Plan)
- **Backend (FastAPI + LangGraph):** Render Free Tier *(or Hugging Face Spaces Free)*
- **Database (`PostgreSQL + pgvector`):** Supabase Free Tier
- **AI Models:** Google AI Studio (Gemini Free) + GroqCloud (Free LPU)

---

## Before You Start

Make sure you have these **2 free API keys** ready and a **GitHub account**:

1. **Google Gemini API Key** (`GEMINI_API_KEY`)  
   Get it free from [Google AI Studio](https://aistudio.google.com/apikey).
2. **Groq API Key** (`GROQ_API_KEY`)  
   Get it free from [GroqCloud Console](https://console.groq.com/keys).
3. **Push Your Code to GitHub**  
   Double-check `git status` first so `.env` and `backend/.env` are never committed (already protected by `.gitignore`).

---

## Step 1: Set Up Free Database on Supabase

1. Go to [Supabase](https://supabase.com), sign in, and click **New Project** (select **Free Plan**).
2. Enable **`pgvector`**:
   - Go to **Database -> Extensions**
   - Search `vector` and turn it **ON**
3. Copy your **Session Pooler** connection string (**very important**):
   - Click **Connect** at the top of your Supabase project
   - Choose **Method: Session pooler** (port **5432**, IPv4-compatible)
   - Avoid *Direct connection* (IPv6-only, fails on Render Free) and avoid *Transaction pooler* on port `6543` (incompatible with `asyncpg` prepared statements)
4. Copy the URI and replace `postgresql://` with `postgresql+asyncpg://`:

```text
postgresql+asyncpg://postgres.YOUR_PROJECT_REF:YOUR_DB_PASSWORD@aws-0-YOUR_REGION.pooler.supabase.com:5432/postgres
```

> NeuroRoute AI creates all tables (`executions`, `semantic_cache`, `document_chunks`, `workspace_documents`, `bandit_arm_stats`, `system_settings`, etc.) automatically on first startup.

---

## Step 2: Deploy the Backend (Choose Option A or B)

### Option A: Render Free Tier (Easiest Setup)

1. Go to [Render](https://render.com) -> **New +** -> **Web Service** -> select your GitHub repo.
2. Fill in these exact build settings:
   - **Name:** `neuroroute-backend`
   - **Region:** **`Oregon (US West)`** or **`Ohio (US East)`** *(required — do not select EU/Frankfurt or unsupported regions, or Google Gemini API will reject requests with `400 FAILED_PRECONDITION: User location is not supported`)*
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Instance Type:** `Free ($0/month)`
3. Add the **Environment Variables** listed below, then click **Create Web Service**.
4. After deploy finishes, open this URL to verify:
   `https://YOUR-BACKEND-NAME.onrender.com/api/v1/health`

---

### Option B: Hugging Face Spaces (Best If You Need 16 GB RAM Free)

Render Free gives `512 MB` RAM and sleeps after 15 mins idle. Hugging Face Spaces gives **16 GB RAM free** with zero credit card:

1. Create a **New Space** at [Hugging Face Spaces](https://huggingface.co/new-space):
   - **SDK:** `Docker` (Blank template)
   - **Hardware:** `CPU basic · 2 vCPU · 16 GB RAM · FREE`
   - **Visibility:** `Public`
2. Push your `backend/` files (`app/`, `requirements.txt`, `Dockerfile`) to that Space repo.
3. In `backend/Dockerfile`, change port `8000` to **`7860`** (Hugging Face requirement):

```dockerfile
EXPOSE 7860
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860"]
```

4. Add the **Environment Variables** below under **Space Settings -> Variables and secrets**.
5. Your backend URL will be:
   `https://YOUR-USERNAME-YOUR-SPACE.hf.space`

---

### Backend Environment Variables (Copy & Fill In)

Paste these into **Render** or **Hugging Face Spaces**:

```env
APP_ENV=production
APP_DEBUG=false
PYTHON_VERSION=3.12.7

# Generate a random secret with: openssl rand -hex 32
SECRET_KEY=replace-with-random-32-char-secret
NEUROROUTE_GATEWAY_KEY=replace-with-your-own-gateway-bearer-key

# Supabase Session Pooler (port 5432)
DATABASE_URL=postgresql+asyncpg://postgres.REF:PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres

# Gemini Models & Embeddings
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL_LIGHT=gemini-3.5-flash-lite
GEMINI_MODEL_STANDARD=gemini-3.5-flash
GEMINI_MODEL_ADVANCED=gemini-3.6-flash

# Groq LPU Models
GROQ_API_KEY=your-groq-api-key
GROQ_MODEL_LIGHT=openai/gpt-oss-20b
GROQ_MODEL_STANDARD=openai/gpt-oss-120b
GROQ_MODEL_ADVANCED=openai/gpt-oss-120b

# Update this with your real Vercel URL after Step 3
CORS_ORIGINS=["http://localhost:3000"]
```

---

## Step 3: Deploy the Frontend on Vercel

1. Go to [Vercel](https://vercel.com) -> **Add New Project** -> import your GitHub repository.
2. Configure **Project Settings**:
   - **Framework Preset:** `Next.js`
   - **Root Directory:** `frontend` *(must be set to `frontend`, not repo root)*
   - **Build Command:** `npm run build`
   - **Install Command:** `npm install`
3. Add **1 Environment Variable** (do NOT put a trailing `/` at the end):
   - **Key:** `NEXT_PUBLIC_API_URL`
   - **Value:** `https://YOUR-BACKEND-URL` (from Step 2)
4. Click **Deploy** and copy your live Vercel URL (for example: `https://neuroroute-ai.vercel.app`).
5. **Connect CORS on Backend (Final Link):**
   - Go back to **Render** or **Hugging Face Spaces** environment variables
   - Update `CORS_ORIGINS` to include your Vercel domain:
     ```env
     CORS_ORIGINS=["https://neuroroute-ai.vercel.app","http://localhost:3000"]
     ```
   - Save and restart/redeploy the backend once.

---

## Step 4: Optional — Keep Render Awake for Free

If you use **Render Free Tier**, it goes to sleep after 15 minutes of no traffic (~30s wake-up delay). To keep it warm:

1. Open [cron-job.org](https://cron-job.org) or [UptimeRobot](https://uptimerobot.com) (free).
2. Add an HTTP `GET` check every **14 minutes** to:
   `https://YOUR-BACKEND-NAME.onrender.com/api/v1/health`

> Always ping `/api/v1/health` (free DB check), **not** `/api/v1/system/ping` (which calls Gemini/Groq APIs and uses daily quota).

---

## Step 5: Verify Everything Live

Open your Vercel URL (`https://neuroroute-ai.vercel.app`) and test these 5 features:

1. **Settings Diagnostics (`/settings`):**
   - Click **Test Connections / Ping** -> confirm `DATABASE`, `GOOGLE GEMINI`, and `GROQ LPU` all show connected.
   - Edit a guardrail limit, click **Save Settings**, and refresh the page to confirm PostgreSQL saved it.
2. **PII / Secret Firewall (`/playground`):**
   - Test a prompt containing a fake email (`test@example.com`) and dummy key (`sk-proj-Test1234567890abcdefghij`).
   - Confirm the subtle **`Redacted 2 secrets`** badge appears on the reply.
3. **Level 4 Consensus Debate (`/playground`):**
   - Turn on **Consensus Debate** inside the `Auto` menu and run a complex prompt -> confirm Agreement % and Candidate comparison load.
4. **Workspace Knowledge Base & Bandit (`/playground` & `/analytics`):**
   - Click **Manage KB**, upload a TXT/PDF/CSV file, enable **Ground KB**, and ask a question about the document.
   - Click 👍 on an answer and check `/analytics` to confirm Bandit stats update.
5. **OpenAI-Compatible Gateway (`/v1/chat/completions`):**

```bash
curl -i https://YOUR-BACKEND-URL/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_NEUROROUTE_GATEWAY_KEY" \
  -d '{
    "model": "neuroroute-auto",
    "messages": [{"role": "user", "content": "Explain consistent hashing in 2 sentences."}]
  }'
```

---

## Quick Troubleshooting

- **Gemini returns `400 FAILED_PRECONDITION ('User location is not supported for the API use.')`:**  
  Google Gemini Developer API restricts traffic originating from unsupported server regions (e.g., Frankfurt/EU edge regions). Deploy or move your Render service to **`Oregon (US West)`** or **`Ohio (US East)`**, trigger a redeploy, and verify under **Settings -> Test Connections / Ping**. (In **`Auto`** mode, NeuroRoute automatically fails over to Groq LPUs when Gemini is geo-blocked.)

- **Browser shows CORS error:**  
  Check `CORS_ORIGINS` on backend uses double quotes in JSON format: `["https://your-app.vercel.app"]` with no trailing slash.

- **Backend says Supabase connection unreachable:**  
  Switch from Direct Connection to Supabase **Session Pooler** (host contains `pooler.supabase.com`, port `5432`).

- **`asyncpg` PreparedStatement error:**  
  You used port `6543` (Transaction pooler). Change the port back to **`5432`**.

- **Vercel Playground shows `Network Error`:**  
  Check `NEXT_PUBLIC_API_URL` starts with `https://` and has **no trailing `/`**. Trigger a Vercel redeploy after changing env vars.

- **Vercel fails to find `package.json`:**  
  Set Vercel **Root Directory** to `frontend`.
