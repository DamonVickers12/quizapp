import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import { fileURLToPath } from "url";
import path from "path";
import { authenticate, createToken } from "./middleware/auth.js";
import {
  extractQuestionsFromPdfText,
  generateHint,
  generateStudyPlan,
  generateWrongAnswerExplanation
} from "./services/gemini.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, ".env") });

const app = express();
const port = process.env.PORT || 3001;
const host = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

async function uploadPdf(req, res, next) {
  try {
    const { default: multer } = await import("multer");
    const upload = multer({
      storage: multer.memoryStorage(),
      limits: {
        fileSize: 7 * 1024 * 1024
      }
    }).single("pdf");

    return upload(req, res, next);
  } catch (error) {
    return next(error);
  }
}

async function queryDb(text, params) {
  const { query } = await import("./db.js");
  return query(text, params);
}

async function getDbClient() {
  const { getClient } = await import("./db.js");
  return getClient();
}

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error(`CORS blocked request from ${origin}`));
    }
  })
);
app.use(express.json({ limit: "1mb" }));

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function validateSignup({ username, email, password }) {
  if (!username || username.trim().length < 3) {
    return "Username must be at least 3 characters.";
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Enter a valid email address.";
  }

  if (!password || password.length < 8) {
    return "Password must be at least 8 characters.";
  }

  return null;
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email
  };
}

function normalizeUserAnswer(question, answer) {
  const value = String(answer || "").trim();

  if (question.question_type === "true_false") {
    const lower = value.toLowerCase();
    if (lower.startsWith("t")) return "true";
    if (lower.startsWith("f")) return "false";
    return "";
  }

  return value.charAt(0).toUpperCase();
}

async function ensureQuizOwnership(quizId, userId) {
  const result = await queryDb(
    "SELECT id, title, time_limit, source_pdf, created_at FROM quizzes WHERE id = $1 AND user_id = $2",
    [quizId, userId]
  );

  return result.rows[0] || null;
}

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "ai-quiz-backend" });
});

app.post(
  "/auth/signup",
  asyncHandler(async (req, res) => {
    const username = String(req.body.username || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const validationError = validateSignup({ username, email, password });

    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const { default: bcrypt } = await import("bcryptjs");
    const hash = await bcrypt.hash(password, 12);

    try {
      const result = await queryDb(
        "INSERT INTO users (username, email, password) VALUES ($1, $2, $3) RETURNING id, username, email",
        [username, email, hash]
      );
      const user = result.rows[0];
      return res.status(201).json({ user: publicUser(user), token: createToken(user) });
    } catch (error) {
      if (error.code === "23505") {
        return res.status(409).json({ message: "That username or email is already in use." });
      }
      throw error;
    }
  })
);

app.post(
  "/auth/login",
  asyncHandler(async (req, res) => {
    const identifier = String(req.body.identifier || req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!identifier || !password) {
      return res.status(400).json({ message: "Email/username and password are required." });
    }

    const result = await queryDb(
      "SELECT id, username, email, password FROM users WHERE lower(email) = $1 OR lower(username) = $1",
      [identifier]
    );
    const user = result.rows[0];

    const { default: bcrypt } = await import("bcryptjs");

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: "Invalid login credentials." });
    }

    return res.json({ user: publicUser(user), token: createToken(user) });
  })
);

app.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const result = await queryDb("SELECT id, username, email FROM users WHERE id = $1", [req.user.id]);
    const user = result.rows[0];

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    return res.json({ user: publicUser(user) });
  })
);

app.post(
  "/quizzes",
  authenticate,
  uploadPdf,
  asyncHandler(async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: "Upload a PDF file to create a quiz." });
    }

    if (!req.file.originalname.toLowerCase().endsWith(".pdf")) {
      return res.status(400).json({ message: "Only PDF uploads are supported." });
    }

    const { default: pdfParse } = await import("pdf-parse");
    const parsedPdf = await pdfParse(req.file.buffer);
    const pdfText = String(parsedPdf.text || "").trim();

    if (pdfText.length < 40) {
      return res.status(400).json({
        message: "This PDF does not appear to contain selectable text. Try a text-based PDF instead of a scanned image."
      });
    }

    const questions = await extractQuestionsFromPdfText(pdfText);

    if (questions.length === 0) {
      return res.status(422).json({
        message: "Gemini could not find usable quiz questions in that PDF."
      });
    }

    const title =
      String(req.body.title || "").trim() ||
      req.file.originalname.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ");
    const timeLimit = Math.min(Math.max(Number(req.body.timeLimit) || 600, 60), 7200);

    const client = await getDbClient();

    try {
      await client.query("BEGIN");

      const quizResult = await client.query(
        "INSERT INTO quizzes (user_id, title, source_pdf, time_limit) VALUES ($1, $2, $3, $4) RETURNING id, title, time_limit, created_at",
        [req.user.id, title.slice(0, 200), req.file.originalname.slice(0, 255), timeLimit]
      );
      const quiz = quizResult.rows[0];

      for (const question of questions) {
        await client.query(
          `INSERT INTO questions
            (quiz_id, question_text, question_type, options, correct_answer, topic, position)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            quiz.id,
            question.question,
            question.type,
            JSON.stringify(question.options),
            question.correct_answer,
            question.topic,
            question.position
          ]
        );
      }

      await client.query("COMMIT");

      return res.status(201).json({
        quiz,
        questionCount: questions.length
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

app.get(
  "/quizzes",
  authenticate,
  asyncHandler(async (req, res) => {
    const result = await queryDb(
      `SELECT
          q.id,
          q.title,
          q.source_pdf,
          q.time_limit,
          q.created_at,
          COUNT(questions.id)::int AS question_count,
          MAX(attempts.completed_at) AS last_attempt_at,
          (
            SELECT CONCAT(a.score, '/', a.total)
            FROM attempts a
            WHERE a.quiz_id = q.id AND a.user_id = $1
            ORDER BY a.completed_at DESC
            LIMIT 1
          ) AS latest_score
       FROM quizzes q
       LEFT JOIN questions ON questions.quiz_id = q.id
       LEFT JOIN attempts ON attempts.quiz_id = q.id AND attempts.user_id = $1
       WHERE q.user_id = $1
       GROUP BY q.id
       ORDER BY q.created_at DESC`,
      [req.user.id]
    );

    return res.json({ quizzes: result.rows });
  })
);

app.get(
  "/quizzes/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const quiz = await ensureQuizOwnership(req.params.id, req.user.id);

    if (!quiz) {
      return res.status(404).json({ message: "Quiz not found." });
    }

    const questionsResult = await queryDb(
      `SELECT id, question_text, question_type, options, topic, position
       FROM questions
       WHERE quiz_id = $1
       ORDER BY position ASC`,
      [quiz.id]
    );

    return res.json({ quiz, questions: questionsResult.rows });
  })
);

app.post(
  "/quizzes/:id/hint",
  authenticate,
  asyncHandler(async (req, res) => {
    const quiz = await ensureQuizOwnership(req.params.id, req.user.id);

    if (!quiz) {
      return res.status(404).json({ message: "Quiz not found." });
    }

    const questionId = Number(req.body.questionId);
    const questionResult = await queryDb(
      `SELECT id, question_text, question_type, options, correct_answer
       FROM questions
       WHERE id = $1 AND quiz_id = $2`,
      [questionId, quiz.id]
    );
    const question = questionResult.rows[0];

    if (!question) {
      return res.status(404).json({ message: "Question not found." });
    }

    const hint = await generateHint(question);
    return res.json({ hint });
  })
);

app.post(
  "/quizzes/:id/submit",
  authenticate,
  asyncHandler(async (req, res) => {
    const quiz = await ensureQuizOwnership(req.params.id, req.user.id);

    if (!quiz) {
      return res.status(404).json({ message: "Quiz not found." });
    }

    const submittedAnswers = req.body.answers || {};
    const questionResult = await queryDb(
      `SELECT id, question_text, question_type, options, correct_answer, topic, position
       FROM questions
       WHERE quiz_id = $1
       ORDER BY position ASC`,
      [quiz.id]
    );
    const questions = questionResult.rows;

    let score = 0;
    const review = [];
    const wrongQuestions = [];

    for (const question of questions) {
      const userAnswer = normalizeUserAnswer(question, submittedAnswers[question.id]);
      const correctAnswer = String(question.correct_answer).trim();
      const isCorrect = userAnswer === correctAnswer;

      if (isCorrect) {
        score += 1;
      } else {
        wrongQuestions.push(question);
      }

      review.push({
        questionId: question.id,
        questionText: question.question_text,
        questionType: question.question_type,
        options: question.options || [],
        topic: question.topic,
        userAnswer: userAnswer || null,
        correctAnswer,
        isCorrect,
        explanation: null
      });
    }

    for (const item of review.filter((entry) => !entry.isCorrect)) {
      const sourceQuestion = questions.find((question) => question.id === item.questionId);

      try {
        item.explanation = await generateWrongAnswerExplanation(sourceQuestion, item.userAnswer);
      } catch {
        item.explanation = `The correct answer is ${item.correctAnswer}. Review ${item.topic || "this topic"} and try a similar question again.`;
      }
    }

    let studyPlan;
    try {
      studyPlan = await generateStudyPlan(wrongQuestions, score, questions.length);
    } catch {
      studyPlan = "Review the questions you missed, then retake the quiz after restudying those topics.";
    }

    const attemptResult = await queryDb(
      `INSERT INTO attempts (quiz_id, user_id, score, total, answers, study_plan)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, score, total, completed_at`,
      [
        quiz.id,
        req.user.id,
        score,
        questions.length,
        JSON.stringify({ submittedAnswers, review }),
        studyPlan
      ]
    );

    return res.status(201).json({
      attempt: attemptResult.rows[0],
      review,
      studyPlan
    });
  })
);

app.get(
  "/attempts",
  authenticate,
  asyncHandler(async (req, res) => {
    const result = await queryDb(
      `SELECT
          attempts.id,
          attempts.quiz_id,
          quizzes.title AS quiz_title,
          attempts.score,
          attempts.total,
          attempts.study_plan,
          attempts.completed_at
       FROM attempts
       JOIN quizzes ON quizzes.id = attempts.quiz_id
       WHERE attempts.user_id = $1
       ORDER BY attempts.completed_at DESC
       LIMIT 25`,
      [req.user.id]
    );

    return res.json({ attempts: result.rows });
  })
);

app.use((error, req, res, next) => {
  if (error.name === "MulterError") {
    return res.status(400).json({ message: error.message });
  }

  if (error.status) {
    return res.status(error.status).json({ message: error.message });
  }

  console.error(error);
  return res.status(500).json({ message: "Something went wrong on the server." });
});

app.listen(port, host, () => {
  console.log(`AI Quiz backend running on http://${host}:${port}`);
});
