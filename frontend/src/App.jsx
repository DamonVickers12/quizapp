import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { api, getApiError } from "./api.js";

function formatDate(value) {
  if (!value) return "Not attempted";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function useAuth() {
  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem("user");
    return raw ? JSON.parse(raw) : null;
  });

  function saveSession(nextUser, nextToken) {
    localStorage.setItem("token", nextToken);
    localStorage.setItem("user", JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setToken(null);
    setUser(null);
  }

  return { token, user, saveSession, logout };
}

function Shell({ user, onLogout, children }) {
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/app" aria-label="QuizForge AI dashboard">
          <span className="brand-mark">Q</span>
          <span>QuizForge AI</span>
        </Link>
        {user ? (
          <div className="topbar-actions">
            <span className="user-chip">{user.username}</span>
            <button className="ghost-button" onClick={onLogout}>
              Sign out
            </button>
          </div>
        ) : null}
      </header>
      {children}
    </div>
  );
}

function ProtectedRoute({ token, children }) {
  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function AuthPage({ mode, onAuth }) {
  const navigate = useNavigate();
  const isSignup = mode === "signup";
  const [form, setForm] = useState({
    username: "",
    email: "",
    identifier: "",
    password: ""
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const payload = isSignup
        ? {
            username: form.username,
            email: form.email,
            password: form.password
          }
        : {
            identifier: form.identifier,
            password: form.password
          };
      const response = await api.post(isSignup ? "/auth/signup" : "/auth/login", payload);
      onAuth(response.data.user, response.data.token);
      navigate("/app");
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-panel">
        <p className="eyebrow">Project 2 Fullstack App</p>
        <h1>{isSignup ? "Create your quiz workspace" : "Welcome back"}</h1>
        <p className="lede">
          Upload a study PDF, let Gemini extract questions, then take a timed quiz with hints,
          explanations, and a saved study plan.
        </p>

        <form className="auth-form" onSubmit={handleSubmit}>
          {isSignup ? (
            <>
              <label>
                Username
                <input
                  autoComplete="username"
                  value={form.username}
                  onChange={(event) => setForm({ ...form, username: event.target.value })}
                  required
                  minLength={3}
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  required
                />
              </label>
            </>
          ) : (
            <label>
              Email or username
              <input
                autoComplete="username"
                value={form.identifier}
                onChange={(event) => setForm({ ...form, identifier: event.target.value })}
                required
              />
            </label>
          )}
          <label>
            Password
            <input
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              required
              minLength={8}
            />
          </label>

          {error ? <p className="form-error">{error}</p> : null}

          <button className="primary-button full-width" disabled={loading}>
            {loading ? "Working..." : isSignup ? "Sign up" : "Sign in"}
          </button>
        </form>

        <p className="switcher">
          {isSignup ? "Already have an account?" : "Need an account?"}{" "}
          <Link to={isSignup ? "/login" : "/signup"}>{isSignup ? "Sign in" : "Sign up"}</Link>
        </p>
      </section>
    </main>
  );
}

function Dashboard() {
  const navigate = useNavigate();
  const [quizzes, setQuizzes] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [title, setTitle] = useState("");
  const [timeLimit, setTimeLimit] = useState(600);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function loadDashboard() {
    setLoading(true);
    setError("");

    try {
      const [quizResponse, attemptResponse] = await Promise.all([
        api.get("/quizzes"),
        api.get("/attempts")
      ]);
      setQuizzes(quizResponse.data.quizzes);
      setAttempts(attemptResponse.data.attempts);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleUpload(event) {
    event.preventDefault();

    if (!file) {
      setError("Choose a PDF first.");
      return;
    }

    setUploading(true);
    setError("");

    const data = new FormData();
    data.append("pdf", file);
    data.append("title", title);
    data.append("timeLimit", timeLimit);

    try {
      const response = await api.post("/quizzes", data, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      navigate(`/quiz/${response.data.quiz.id}`);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setUploading(false);
    }
  }

  return (
    <main className="dashboard">
      <section className="hero-band">
        <div>
          <p className="eyebrow">AI Quiz Generator</p>
          <h1>Turn a study PDF into a timed practice quiz.</h1>
        </div>
        <div className="hero-stats">
          <span>{quizzes.length}</span>
          <p>saved quizzes</p>
        </div>
      </section>

      <section className="workspace-grid">
        <form className="upload-panel" onSubmit={handleUpload}>
          <h2>Create quiz</h2>
          <label>
            Quiz title
            <input
              placeholder="Computer science practice test"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            Time limit
            <select value={timeLimit} onChange={(event) => setTimeLimit(Number(event.target.value))}>
              <option value={300}>5 minutes</option>
              <option value={600}>10 minutes</option>
              <option value={900}>15 minutes</option>
              <option value={1200}>20 minutes</option>
            </select>
          </label>
          <label className="file-drop">
            <span>{file ? file.name : "Choose a text-based PDF"}</span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
            />
          </label>
          {error ? <p className="form-error">{error}</p> : null}
          <button className="primary-button" disabled={uploading}>
            {uploading ? "Generating with Gemini..." : "Generate quiz"}
          </button>
        </form>

        <section className="panel">
          <div className="section-heading">
            <h2>Your quizzes</h2>
            <button className="ghost-button" onClick={loadDashboard} disabled={loading}>
              Refresh
            </button>
          </div>
          {loading ? <p className="muted">Loading quizzes...</p> : null}
          {!loading && quizzes.length === 0 ? (
            <p className="empty-state">Upload a PDF to create your first quiz.</p>
          ) : null}
          <div className="quiz-list">
            {quizzes.map((quiz) => (
              <article className="quiz-row" key={quiz.id}>
                <div>
                  <h3>{quiz.title}</h3>
                  <p>
                    {quiz.question_count} questions · {formatDate(quiz.created_at)}
                  </p>
                </div>
                <div className="row-actions">
                  {quiz.latest_score ? <span className="score-pill">{quiz.latest_score}</span> : null}
                  <button className="secondary-button" onClick={() => navigate(`/quiz/${quiz.id}`)}>
                    Start
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </section>

      <section className="panel history-panel">
        <h2>Recent attempts</h2>
        {attempts.length === 0 ? (
          <p className="empty-state">Completed quiz attempts will appear here.</p>
        ) : (
          <div className="attempt-list">
            {attempts.map((attempt) => (
              <article key={attempt.id} className="attempt-row">
                <div>
                  <h3>{attempt.quiz_title}</h3>
                  <p>{formatDate(attempt.completed_at)}</p>
                </div>
                <span className="score-pill">
                  {attempt.score}/{attempt.total}
                </span>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function QuizPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [remaining, setRemaining] = useState(0);
  const [hints, setHints] = useState({});
  const [hintLoading, setHintLoading] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const answeredCount = useMemo(
    () => questions.filter((question) => answers[question.id]).length,
    [questions, answers]
  );

  useEffect(() => {
    let ignore = false;

    async function loadQuiz() {
      setLoading(true);
      setError("");

      try {
        const response = await api.get(`/quizzes/${id}`);
        if (!ignore) {
          setQuiz(response.data.quiz);
          setQuestions(response.data.questions);
          setRemaining(response.data.quiz.time_limit || 600);
        }
      } catch (err) {
        if (!ignore) setError(getApiError(err));
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadQuiz();

    return () => {
      ignore = true;
    };
  }, [id]);

  useEffect(() => {
    if (loading || result || submitting || remaining <= 0) return undefined;

    const timer = window.setInterval(() => {
      setRemaining((current) => Math.max(current - 1, 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [loading, result, submitting, remaining]);

  async function getHint(questionId) {
    setHintLoading(questionId);
    setError("");

    try {
      const response = await api.post(`/quizzes/${id}/hint`, { questionId });
      setHints({ ...hints, [questionId]: response.data.hint });
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setHintLoading(null);
    }
  }

  async function submitQuiz() {
    setSubmitting(true);
    setError("");

    try {
      const response = await api.post(`/quizzes/${id}/submit`, { answers });
      setResult(response.data);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="quiz-screen">
        <p className="muted">Loading quiz...</p>
      </main>
    );
  }

  if (error && !quiz) {
    return (
      <main className="quiz-screen">
        <div className="panel">
          <p className="form-error">{error}</p>
          <button className="secondary-button" onClick={() => navigate("/app")}>
            Back to dashboard
          </button>
        </div>
      </main>
    );
  }

  if (result) {
    return <ReviewScreen quiz={quiz} result={result} onBack={() => navigate("/app")} />;
  }

  return (
    <main className="quiz-screen">
      <section className="quiz-header">
        <button className="ghost-button" onClick={() => navigate("/app")}>
          Back
        </button>
        <div>
          <p className="eyebrow">Timed Quiz</p>
          <h1>{quiz.title}</h1>
        </div>
        <div className={remaining < 60 ? "timer urgent" : "timer"}>{formatTime(remaining)}</div>
      </section>

      <section className="quiz-progress">
        <span>
          {answeredCount}/{questions.length} answered
        </span>
        <div>
          <span style={{ width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%` }} />
        </div>
      </section>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="question-stack">
        {questions.map((question, index) => (
          <article className="question-card" key={question.id}>
            <div className="question-title">
              <span>{index + 1}</span>
              <h2>{question.question_text}</h2>
            </div>
            <div className="choice-list">
              {(question.options || []).map((option, optionIndex) => {
                const answerValue =
                  question.question_type === "true_false"
                    ? option.toLowerCase()
                    : String.fromCharCode(65 + optionIndex);

                return (
                  <label
                    className={answers[question.id] === answerValue ? "choice selected" : "choice"}
                    key={option}
                  >
                    <input
                      type="radio"
                      name={`question-${question.id}`}
                      checked={answers[question.id] === answerValue}
                      onChange={() =>
                        setAnswers({
                          ...answers,
                          [question.id]: answerValue
                        })
                      }
                    />
                    <span>{option}</span>
                  </label>
                );
              })}
            </div>
            <div className="question-footer">
              <button
                className="ghost-button"
                onClick={() => getHint(question.id)}
                disabled={hintLoading === question.id}
              >
                {hintLoading === question.id ? "Getting hint..." : "Hint"}
              </button>
              {hints[question.id] ? <p className="hint-text">{hints[question.id]}</p> : null}
            </div>
          </article>
        ))}
      </div>

      <div className="submit-bar">
        <p>
          {answeredCount === questions.length
            ? "All questions answered."
            : "You can submit with unanswered questions."}
        </p>
        <button className="primary-button" onClick={submitQuiz} disabled={submitting || questions.length === 0}>
          {submitting ? "Scoring..." : "Submit quiz"}
        </button>
      </div>
    </main>
  );
}

function ReviewScreen({ quiz, result, onBack }) {
  const percentage = Math.round((result.attempt.score / result.attempt.total) * 100);

  return (
    <main className="review-screen">
      <section className="review-hero">
        <div>
          <p className="eyebrow">Review</p>
          <h1>{quiz.title}</h1>
          <p>
            Score: {result.attempt.score}/{result.attempt.total}
          </p>
        </div>
        <div className="grade-ring">{percentage}%</div>
      </section>

      <section className="panel">
        <h2>Gemini study plan</h2>
        <div className="study-plan">
          {result.studyPlan.split("\n").map((line, index) => (
            <p key={`${line}-${index}`}>{line.replace(/^###\s*/, "")}</p>
          ))}
        </div>
      </section>

      <section className="review-list">
        {result.review.map((item, index) => (
          <article className={item.isCorrect ? "review-card correct" : "review-card missed"} key={item.questionId}>
            <div className="question-title">
              <span>{index + 1}</span>
              <h2>{item.questionText}</h2>
            </div>
            <p>
              Your answer: <strong>{item.userAnswer || "No answer"}</strong>
            </p>
            <p>
              Correct answer: <strong>{item.correctAnswer}</strong>
            </p>
            {!item.isCorrect && item.explanation ? <p className="hint-text">{item.explanation}</p> : null}
          </article>
        ))}
      </section>

      <button className="primary-button" onClick={onBack}>
        Back to dashboard
      </button>
    </main>
  );
}

export default function App() {
  const auth = useAuth();

  return (
    <Shell user={auth.user} onLogout={auth.logout}>
      <Routes>
        <Route path="/" element={<Navigate to={auth.token ? "/app" : "/login"} replace />} />
        <Route path="/login" element={<AuthPage mode="login" onAuth={auth.saveSession} />} />
        <Route path="/signup" element={<AuthPage mode="signup" onAuth={auth.saveSession} />} />
        <Route
          path="/app"
          element={
            <ProtectedRoute token={auth.token}>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/quiz/:id"
          element={
            <ProtectedRoute token={auth.token}>
              <QuizPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}
