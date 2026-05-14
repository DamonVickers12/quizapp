# QuizForge AI

QuizForge AI is a full-stack study quiz app for Project 2. A user signs up, uploads a text-based PDF, and the backend uses Google Gemini to extract multiple-choice and true/false questions. The user can take a timed quiz, request hints, submit answers, and receive explanations plus a short study plan.

## Live Project

- GitHub repository: `https://github.com/DamonVickers12/quizapp`
- Deployed frontend: `https://quizapp-ashy-ten.vercel.app`
- Deployed backend API: `https://quizforge-ai-backend.onrender.com`
- Test username/email: `grader@example.com`
- Test password: `Project2!`

## Features

- Signup and signin with bcrypt password hashing
- JWT-protected API routes
- PDF upload and text extraction with `pdf-parse`
- Google Gemini API integration for quiz extraction, hints, explanations, and study plans
- Timed quiz UI with answer tracking
- Persistent quiz history and attempt scores
- PostgreSQL database schema with users, quizzes, questions, and attempts
- Vercel-ready React frontend and Render-ready Express backend

## Tech Stack

- Frontend: React, Vite, Axios, React Router
- Backend: Node.js, Express, Multer, pdf-parse
- Auth: bcryptjs and JSON Web Tokens
- Database: PostgreSQL with the `pg` package
- AI model: Google Gemini API, default model `gemini-2.5-flash`

## API Used

This project uses the **Google Gemini API**, also called the Google Generative Language API, through the official `@google/generative-ai` npm package.

The app uses Gemini for:

- Extracting quiz questions from uploaded PDF text
- Generating hints during a quiz
- Explaining incorrect answers after submission
- Creating a personalized study plan from missed topics

The frontend never calls Gemini directly. All Gemini requests go through the Express backend so the `GEMINI_API_KEY` stays private.

## Local Setup

Install all dependencies:

```bash
npm run install:all
```

Create a backend environment file:

```bash
cp backend/.env.example backend/.env
```

Fill in `backend/.env`:

```bash
DATABASE_URL=postgresql://postgres:password@localhost:5432/ai_quiz_app
JWT_SECRET=replace-this-with-a-long-random-secret
GEMINI_API_KEY=your-google-gemini-api-key
GEMINI_MODEL=gemini-2.5-flash
CORS_ORIGIN=http://127.0.0.1:5175
PORT=3010
```

Create a frontend environment file:

```bash
cp frontend/.env.example frontend/.env
```

Initialize the database:

```bash
npm run db:init --prefix backend
```

Optionally create the grader test user:

```bash
npm run seed --prefix backend
```

Default test credentials from the seed script:

```text
Email: grader@example.com
Password: Project2!
```

Run the backend:

```bash
npm run dev --prefix backend
```

The backend server runs at:

```text
http://127.0.0.1:3010
```

Health check route:

```text
http://127.0.0.1:3010/health
```

Run the frontend in a second terminal:

```bash
npm run dev:frontend
```

Open:

```text
http://127.0.0.1:5175
```

You can also start both servers together from the project root:

```bash
npm run dev
```

Then open:

```text
http://127.0.0.1:5175
```

## VS Code Setup

Open the included workspace file:

```text
QuizForge-AI.code-workspace
```

Recommended first steps in VS Code:

1. Install the recommended extensions when VS Code prompts you.
2. Copy `backend/.env.example` to `backend/.env` and fill in `DATABASE_URL`, `JWT_SECRET`, and `GEMINI_API_KEY`.
3. Copy `frontend/.env.example` to `frontend/.env`.
4. Run task `install: all`.
5. Run task `backend: init db`.
6. Run task `backend: seed grader`.
7. Run task `dev: full app`, or type `npm run dev` in the terminal.

Debug profiles are included for `Debug Backend`, `Debug Frontend in Chrome`, and `Debug Full App`.

Local development ports:

- Frontend: `http://127.0.0.1:5175`
- Backend API: `http://127.0.0.1:3010`

## Database Schema

The full schema is in `backend/schema.sql`.

The database uses PostgreSQL with four main tables:

### `users`

| Column | Type | Purpose |
| --- | --- | --- |
| `id` | `SERIAL PRIMARY KEY` | Unique user id |
| `username` | `VARCHAR(50) UNIQUE NOT NULL` | Login/display username |
| `email` | `VARCHAR(120) UNIQUE NOT NULL` | Login email |
| `password` | `VARCHAR(255) NOT NULL` | Bcrypt password hash |
| `created_at` | `TIMESTAMP DEFAULT NOW()` | Account creation time |

### `quizzes`

| Column | Type | Purpose |
| --- | --- | --- |
| `id` | `SERIAL PRIMARY KEY` | Unique quiz id |
| `user_id` | `INT REFERENCES users(id) ON DELETE CASCADE` | Owner of the quiz |
| `title` | `VARCHAR(200) NOT NULL` | Quiz title |
| `source_pdf` | `VARCHAR(255)` | Uploaded PDF filename |
| `time_limit` | `INT DEFAULT 600` | Quiz time limit in seconds |
| `created_at` | `TIMESTAMP DEFAULT NOW()` | Quiz creation time |

### `questions`

| Column | Type | Purpose |
| --- | --- | --- |
| `id` | `SERIAL PRIMARY KEY` | Unique question id |
| `quiz_id` | `INT REFERENCES quizzes(id) ON DELETE CASCADE` | Parent quiz |
| `question_text` | `TEXT NOT NULL` | Question prompt |
| `question_type` | `VARCHAR(20) NOT NULL` | Multiple-choice or true/false type |
| `options` | `JSONB` | Answer options |
| `correct_answer` | `VARCHAR(40) NOT NULL` | Correct answer key/value |
| `explanation` | `TEXT` | Explanation from PDF/Gemini |
| `topic` | `VARCHAR(80)` | Question topic |
| `position` | `INT NOT NULL` | Display order |

### `attempts`

| Column | Type | Purpose |
| --- | --- | --- |
| `id` | `SERIAL PRIMARY KEY` | Unique attempt id |
| `quiz_id` | `INT REFERENCES quizzes(id) ON DELETE CASCADE` | Quiz taken |
| `user_id` | `INT REFERENCES users(id) ON DELETE CASCADE` | User who submitted |
| `score` | `INT NOT NULL` | Number correct |
| `total` | `INT NOT NULL` | Total number of questions |
| `answers` | `JSONB` | Submitted answers and review data |
| `study_plan` | `TEXT` | Gemini-generated study plan |
| `completed_at` | `TIMESTAMP DEFAULT NOW()` | Submission time |

Indexes:

- `idx_questions_quiz` on `questions(quiz_id)`
- `idx_attempts_user` on `attempts(user_id)`
- `idx_quizzes_user` on `quizzes(user_id)`

## API Endpoints

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/auth/signup` | Create user and return JWT |
| `POST` | `/auth/login` | Verify user and return JWT |
| `GET` | `/me` | Return current user |
| `POST` | `/quizzes` | Upload PDF, extract questions with Gemini, save quiz |
| `GET` | `/quizzes` | List current user's saved quizzes |
| `GET` | `/quizzes/:id` | Get quiz questions without exposing answers |
| `POST` | `/quizzes/:id/hint` | Get a Gemini hint for one question |
| `POST` | `/quizzes/:id/submit` | Score quiz and generate feedback |
| `GET` | `/attempts` | List recent attempts |

## Gemini Usage

The frontend never calls Gemini directly. The backend keeps `GEMINI_API_KEY` private and uses Gemini in four places:

1. Extract structured quiz questions from PDF text.
2. Give a one-sentence hint without revealing the answer.
3. Explain wrong answers after submission.
4. Generate a personalized study plan from missed topics.

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the step-by-step deployment checklist.

Backend on Render:

1. Push this project to GitHub.
2. Create a Render PostgreSQL database.
3. Create a Render Web Service for the `backend` folder.
4. Use build command `npm install && npm run db:init && npm run seed`.
5. Use start command `node server.js`.
6. Add `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, `CORS_ORIGIN`, and `PORT`.
7. The build command initializes the schema and creates the grader account.

Frontend on Vercel:

1. Import the same GitHub repo.
2. Set the project root to `frontend`.
3. Add `VITE_API_URL` with the Render backend URL.
4. Deploy.
5. Put the Vercel URL into the backend `CORS_ORIGIN` value on Render.

## Submission Items

```text
GitHub repository URL: https://github.com/DamonVickers12/quizapp
Deployed web app URL: https://quizapp-ashy-ten.vercel.app
Test username/email: grader@example.com
Test password: Project2!
```

## Known Limitations

- The PDF must contain selectable text. Scanned image-only PDFs will not work with `pdf-parse`.
- Render free services can take around 30 seconds to wake up after being idle.
- Gemini can occasionally return malformed JSON, so the backend includes one repair attempt before failing gracefully.
