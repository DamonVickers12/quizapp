const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-2.5-flash";

async function getModel() {
  if (!process.env.GEMINI_API_KEY) {
    const error = new Error("GEMINI_API_KEY is missing. Add it to backend/.env before using AI features.");
    error.status = 500;
    throw error;
  }

  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return genAI.getGenerativeModel({
    model: MODEL_NAME,
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 4096
    }
  });
}

async function runGemini(prompt) {
  const model = await getModel();
  const result = await model.generateContent(prompt);
  return result.response.text().trim();
}

function stripJsonFences(text) {
  let cleaned = text.trim();

  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  }

  const firstBracket = cleaned.indexOf("[");
  const lastBracket = cleaned.lastIndexOf("]");

  if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
    cleaned = cleaned.slice(firstBracket, lastBracket + 1);
  }

  return cleaned;
}

function normalizeExtractedQuestion(item, index) {
  const type = item.type === "true_false" ? "true_false" : "mcq";
  const question = String(item.question || item.question_text || "").trim();
  const topic = String(item.topic || "general").trim().slice(0, 80);

  if (!question) {
    return null;
  }

  if (type === "true_false") {
    const correct = String(item.correct_answer || item.answer || "").trim().toLowerCase();
    if (!["true", "false"].includes(correct)) {
      return null;
    }

    return {
      type,
      question,
      options: ["True", "False"],
      correct_answer: correct,
      topic,
      position: index + 1
    };
  }

  const options = Array.isArray(item.options)
    ? item.options.map((option) => String(option).trim()).filter(Boolean)
    : [];
  const rawAnswer = String(item.correct_answer || item.answer || "").trim();
  const correct = rawAnswer.charAt(0).toUpperCase();

  if (options.length < 2 || !/^[A-D]$/.test(correct)) {
    return null;
  }

  return {
    type,
    question,
    options: options.slice(0, 4),
    correct_answer: correct,
    topic,
    position: index + 1
  };
}

function parseQuestions(rawText) {
  const parsed = JSON.parse(stripJsonFences(rawText));

  if (!Array.isArray(parsed)) {
    throw new Error("Gemini did not return a JSON array.");
  }

  return parsed
    .map(normalizeExtractedQuestion)
    .filter(Boolean)
    .slice(0, 30)
    .map((question, index) => ({ ...question, position: index + 1 }));
}

function cleanText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/\s+([?.!,;:])/g, "$1")
    .trim();
}

function parseAnswerLetter(value) {
  const match = String(value || "").match(/ANS:\s*([a-d])\.?/i);
  return match ? match[1].toUpperCase() : null;
}

function parseOptionsAndQuestion(blockBeforeAnswer) {
  const lines = blockBeforeAnswer
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const questionLines = [];
  const optionsByLetter = {};
  let currentLetter = null;

  for (const line of lines) {
    const optionMatch = line.match(/^([a-d])\.\s*(.*)$/i);

    if (optionMatch) {
      currentLetter = optionMatch[1].toUpperCase();
      optionsByLetter[currentLetter] = cleanText(optionMatch[2]);
      continue;
    }

    if (currentLetter) {
      optionsByLetter[currentLetter] = cleanText(`${optionsByLetter[currentLetter]} ${line}`);
    } else {
      questionLines.push(line);
    }
  }

  const options = ["A", "B", "C", "D"]
    .map((letter) => optionsByLetter[letter] && `${letter}: ${optionsByLetter[letter]}`)
    .filter(Boolean);

  return {
    question: cleanText(questionLines.join(" ")),
    options
  };
}

function parseTextbookQuestions(pdfText) {
  const questionRegex = /(\d+(?:\.\d+)*)\s+Q\d+:\s*([\s\S]*?)(?=\n\d+(?:\.\d+)*\s+Q\d+:|$)/g;
  const questions = [];
  let match;

  while ((match = questionRegex.exec(pdfText)) !== null && questions.length < 40) {
    const section = match[1];
    const block = match[2];
    const answer = parseAnswerLetter(block);

    if (!answer) {
      continue;
    }

    const beforeAnswer = block.split(/ANS:/i)[0];
    const parsed = parseOptionsAndQuestion(beforeAnswer);

    if (!parsed.question || parsed.options.length < 2) {
      continue;
    }

    questions.push({
      type: "mcq",
      question: parsed.question,
      options: parsed.options,
      correct_answer: answer,
      topic: `Section ${section}`,
      position: questions.length + 1
    });
  }

  return questions;
}

export async function extractQuestionsFromPdfText(pdfText) {
  const textbookQuestions = parseTextbookQuestions(pdfText);

  if (textbookQuestions.length >= 3) {
    return textbookQuestions;
  }

  const prompt = `
You are a quiz extraction engine. Parse the text below, which was extracted from a PDF, and return a JSON array of quiz questions.
The text may contain page numbers, headers, answer keys, and inconsistent spacing. Ignore page numbers and headers.

For each multiple-choice question, return:
{ "type": "mcq", "question": "...", "options": ["A: ...", "B: ...", "C: ...", "D: ..."], "correct_answer": "B", "topic": "short tag" }

For each true/false question, return:
{ "type": "true_false", "question": "...", "correct_answer": "true", "topic": "short tag" }

Return ONLY the JSON array. No markdown fences. No commentary.

TEXT:
${pdfText.slice(0, 28000)}
`;

  const firstResponse = await runGemini(prompt);

  try {
    return parseQuestions(firstResponse);
  } catch {
    const repairPrompt = `
The following response was supposed to be a strict JSON array of quiz questions but was not valid enough to parse.
Convert it into valid JSON only. Use the required fields: type, question, options, correct_answer, topic.

BAD RESPONSE:
${firstResponse}
`;
    return parseQuestions(await runGemini(repairPrompt));
  }
}

export async function generateHint(question) {
  const options = Array.isArray(question.options) ? question.options.join("; ") : "";

  return runGemini(`
A student is stuck on this question. Give them ONE hint that nudges them toward the correct answer WITHOUT revealing it directly. Keep it to one sentence.

Question: ${question.question_text}
Options: ${options}
Correct answer (do NOT reveal): ${question.correct_answer}

Return only the hint.
`);
}

export async function generateWrongAnswerExplanation(question, userAnswer) {
  const options = Array.isArray(question.options) ? question.options.join("; ") : "";

  return runGemini(`
A student answered the following question incorrectly. Write a 2-3 sentence explanation of why the correct answer is correct, in a friendly tutoring tone. Do not be condescending. End with one sentence suggesting what concept to review.

Question: ${question.question_text}
Options: ${options}
Correct answer: ${question.correct_answer}
Student's answer: ${userAnswer || "No answer"}

Return only the explanation text, no JSON, no preamble.
`);
}

export async function generateStudyPlan(wrongQuestions, score, total) {
  if (wrongQuestions.length === 0) {
    return "Great work. You answered every question correctly, so your next step is to review the same material tomorrow and try a harder quiz.";
  }

  const wrongSummary = wrongQuestions
    .map((question) => `- Topic: ${question.topic || "general"} | Question: ${question.question_text}`)
    .join("\n");

  return runGemini(`
Based on this student's quiz results, generate a short personalized study plan.
List the 3 most important topics they should review, ordered by priority. For each topic, give a 1-sentence reason and a 1-sentence study tip.

Wrong answers:
${wrongSummary}

Total score: ${score}/${total}

Format the response as markdown with three "### Topic" headers.
`);
}
