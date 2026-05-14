# Deployment Checklist

Use this once the project is pushed to GitHub.

## 1. GitHub

From the project root:

```bash
git init
git add .
git commit -m "Initial QuizForge AI deployment"
git branch -M main
git remote add origin YOUR_GITHUB_REPO_URL
git push -u origin main
```

Do not commit `backend/.env`, `frontend/.env`, `node_modules`, or `frontend/dist`; they are ignored.

## 2. Render Backend + Postgres

The repo includes `render.yaml`, so use Render Blueprint/IaC if available:

1. Render Dashboard -> New -> Blueprint.
2. Connect the GitHub repo.
3. Select the repo containing `render.yaml`.
4. When prompted, enter:
   - `GEMINI_API_KEY`
   - `CORS_ORIGIN`

For the first deploy, `CORS_ORIGIN` can be temporarily:

```text
*
```

After Vercel deploys, replace it with your Vercel production URL, for example:

```text
https://quizforge-ai.vercel.app
```

The blueprint creates:

- Render web service: `quizforge-ai-backend`
- Render Postgres database: `quizforge-ai-db`
- `DATABASE_URL` wired automatically from the database
- Generated `JWT_SECRET`
- `GEMINI_MODEL=gemini-2.5-flash`
- Build step that installs dependencies, initializes the schema, and seeds the grader account

Render free web services do not support `preDeployCommand`, so the database setup runs in the Blueprint `buildCommand`.

Expected backend health URL:

```text
https://YOUR-BACKEND.onrender.com/health
```

Expected health response:

```json
{"ok":true,"service":"ai-quiz-backend"}
```

## 3. Vercel Frontend

1. Vercel Dashboard -> Add New -> Project.
2. Import the same GitHub repo.
3. Set Root Directory to:

```text
frontend
```

4. Framework should detect as Vite.
5. Add environment variable:

```text
VITE_API_URL=https://YOUR-BACKEND.onrender.com
```

6. Deploy.

The repo includes `frontend/vercel.json` to build `npm run build`, output `dist`, and route React pages back to `index.html`.

## 4. Final Render CORS Update

After Vercel gives you the frontend URL:

1. Go to the Render backend service.
2. Open Environment.
3. Set:

```text
CORS_ORIGIN=https://YOUR-VERCEL-APP.vercel.app
```

4. Redeploy the backend.

## 5. Submission Values

Use these for the assignment:

```text
GitHub repository URL:
Deployed web app URL:
Test username/email: grader@example.com
Test password: Project2!
```
