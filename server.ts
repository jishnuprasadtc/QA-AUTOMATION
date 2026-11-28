import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODEL_NAME = 'gemini-4-hydrogen';
const PORT = Number(process.env.PORT || 3000);

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Please check your Settings > Secrets panel.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithRetry<T>(operation: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err: any) {
      lastError = err;
      const status = err?.status || err?.statusCode;
      const isRetryable = status === 429 || status === 503 || status === 500;
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function formatGeminiError(err: any): { status: number; message: string } {
  const rawMessage = err?.message || 'Unexpected error communicating with Gemini.';
  const status = typeof err?.status === 'number' ? err.status : 500;

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key was rejected or is missing. Please verify your key in Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Gemini quota limit reached. Please wait a moment and retry, or check your API key tier in Settings > Secrets.',
    };
  }
  if (status === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 502,
      message: `Model "${MODEL_NAME}" returned NOT_FOUND. Verify model availability.`,
    };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: rawMessage };
}

const app = express();
app.use(express.json({ limit: '4mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, model: MODEL_NAME });
});

/**
 * Feature 1: Review highlighted rows like a Senior QA Lead
 */
app.post('/api/qa/review', async (req, res) => {
  try {
    const { headers, rows } = req.body as {
      headers?: string[];
      rows?: Array<{ rowNumber: number; values: string[] }>;
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'Select at least one test case row to review.' });
    }

    const ai = getGenAIClient();
    const prompt = `You are a Senior QA Lead mentoring a tester.
Review the selected spreadsheet test case rows carefully.
Column headers (may vary by sheet): ${JSON.stringify(headers || ['Test ID', 'Description', 'Procedure', 'Test Data', 'Expected Result', 'Actual Result', 'Status', 'New Actual', 'New Status', 'Remark'])}

Selected Rows JSON:
${JSON.stringify(rows)}

Provide a concise, actionable Senior QA review:
1. Scores out of 10 (integers 1-10) for Clarity, Readability, and Senior QA Quality.
2. Specific bugs/gaps in the test cases (copy-paste mismatches, missing or vague test data, ambiguous steps, duplicate IDs, status vs actual result mismatches, missing assertions, Expected Results not written as what the system SHOULD perform, or Actual Results that fail to describe what the system CURRENTLY performs).
3. Concrete rewritten improvements for the weakest or flawed rows so the tester can copy or learn directly from them. Every rewritten Expected Result MUST be phrased as what the system should perform (e.g., "The system should ...").
4. 1-2 practical Senior QA learning tips specifically tailored to the patterns observed in these rows.`;

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a pragmatic, thorough Senior QA Lead. Give specific, concrete feedback grounded strictly in the provided rows. Never fabricate rows that were not provided. Enforce standard QA phrasing: Expected Result must state what the system SHOULD perform; Actual Result must state what the system CURRENTLY performs during execution.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              scores: {
                type: Type.OBJECT,
                properties: {
                  clarity: { type: Type.INTEGER, description: 'Score 1 to 10 for clarity.' },
                  readability: { type: Type.INTEGER, description: 'Score 1 to 10 for readability and structure.' },
                  seniorQuality: { type: Type.INTEGER, description: 'Score 1 to 10 for Senior QA engineering rigor.' },
                },
                required: ['clarity', 'readability', 'seniorQuality'],
              },
              summary: {
                type: Type.STRING,
                description: '2-3 sentence executive summary of overall test case quality.',
              },
              issues: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    rowRef: { type: Type.STRING, description: 'Row number or Test ID, e.g. Row 5 (TC_004).' },
                    category: {
                      type: Type.STRING,
                      description: 'Short category like Missing Test Data, Vague Steps, Status Mismatch, Copy-Paste Error, Duplicate ID, or Weak Assertion.',
                    },
                    severity: {
                      type: Type.STRING,
                      description: 'Must be one of: high, medium, low.',
                    },
                    detail: { type: Type.STRING, description: 'Specific finding explaining the exact gap.' },
                  },
                  required: ['rowRef', 'category', 'severity', 'detail'],
                },
              },
              rewrites: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    testId: { type: Type.STRING, description: 'Test ID or Row reference being improved.' },
                    originalSummary: { type: Type.STRING, description: 'Brief note of what needed improvement.' },
                    improvedDescription: { type: Type.STRING, description: 'Rewritten clear test description.' },
                    improvedProcedure: { type: Type.STRING, description: 'Numbered executable test steps separated by newlines.' },
                    improvedTestData: { type: Type.STRING, description: 'Concrete, realistic test data.' },
                    improvedExpectedResult: {
                      type: Type.STRING,
                      description: 'Specific, verifiable expected result stating what the system SHOULD perform (e.g., "The system should ...").',
                    },
                  },
                  required: [
                    'testId',
                    'originalSummary',
                    'improvedDescription',
                    'improvedProcedure',
                    'improvedTestData',
                    'improvedExpectedResult',
                  ],
                },
              },
              mentorTips: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '1 to 2 practical Senior QA learning tips based on these rows.',
              },
            },
            required: ['scores', 'summary', 'issues', 'rewrites', 'mentorTips'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json(parsed);
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 2: Suggest 6-10 important missing scenarios & test data
 */
app.post('/api/qa/suggest', async (req, res) => {
  try {
    const { sheetTitle, rows } = req.body as {
      sheetTitle?: string;
      rows?: string[][];
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'The active tab has no test case rows to analyze.' });
    }

    const cappedRows = rows.slice(0, 80);
    const ai = getGenAIClient();

    const prompt = `You are a Senior QA Engineer mentoring a tester.
Analyze the existing test cases from sheet "${sheetTitle || 'Active Sheet'}" below and:
1. Evaluate the existing suite's coverage:
   - Count how many existing test cases are positive/happy-path (existingPositiveCount) vs negative/validation/error/edge/permission/boundary cases (existingNegativeCount).
   - Estimate the overall current test coverage percentage (estimatedCoveragePercent, integer 0-100) based on requirement depth, positive/negative balance, boundary/error handling, and UI/permission checks.
   - Provide a concise 1-sentence coverageNote highlighting the primary coverage gap.
2. Suggest 6 to 10 IMPORTANT MISSING test cases to strengthen coverage.
Focus on: negative cases, boundary values, role/permission checks, empty/invalid inputs, scheduler/async edge cases, duplicate prevention, and any missing core positive flows.
Do not duplicate scenarios that are already covered in the sheet.
Classify every suggested scenario accurately with case_type: either "negative" (error handling, invalid/empty input, boundary failure, unauthorized access, duplicate/concurrency failure) or "positive" (valid workflow, happy path, valid boundary acceptance, valid UI/state confirmation).
Every expected_result MUST be written as what the system SHOULD perform (e.g., "The system should ...", "An inline validation error should be displayed...").

Existing sheet data (up to 80 rows):
${JSON.stringify(cappedRows)}`;

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a Senior QA Architect. Return an honest coverageSummary of the existing sheet plus 6 to 10 crisp, high-impact missing test cases with realistic, immediately executable test data. Always classify each suggestion as "positive" or "negative" and phrase expected_result as what the system SHOULD perform.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              coverageSummary: {
                type: Type.OBJECT,
                properties: {
                  estimatedCoveragePercent: {
                    type: Type.INTEGER,
                    description: 'Estimated current test coverage percentage of the analyzed sheet (0 to 100).',
                  },
                  existingPositiveCount: {
                    type: Type.INTEGER,
                    description: 'Count of existing positive / happy-path test cases found in the analyzed sheet rows.',
                  },
                  existingNegativeCount: {
                    type: Type.INTEGER,
                    description: 'Count of existing negative / validation / boundary / error test cases found in the analyzed sheet rows.',
                  },
                  coverageNote: {
                    type: Type.STRING,
                    description: 'Concise 1-sentence explanation of the main coverage gap.',
                  },
                },
                required: [
                  'estimatedCoveragePercent',
                  'existingPositiveCount',
                  'existingNegativeCount',
                  'coverageNote',
                ],
              },
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    section: { type: Type.STRING, description: 'Module or Section name.' },
                    case_type: {
                      type: Type.STRING,
                      description: 'Must be exactly "negative" or "positive".',
                    },
                    description: { type: Type.STRING, description: 'Starts with "Verify that ...".' },
                    procedure: { type: Type.STRING, description: 'Clear numbered steps separated by \\n.' },
                    test_data: { type: Type.STRING, description: 'Specific realistic sample input values.' },
                    expected_result: {
                      type: Type.STRING,
                      description: 'Clear verifiable expected outcome phrased as what the system SHOULD perform (using "should").',
                    },
                    qa_mentor_tip: { type: Type.STRING, description: 'Why a Senior QA engineer checks this scenario.' },
                  },
                  required: [
                    'section',
                    'case_type',
                    'description',
                    'procedure',
                    'test_data',
                    'expected_result',
                    'qa_mentor_tip',
                  ],
                },
              },
            },
            required: ['coverageSummary', 'suggestions'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const rawSuggestions = Array.isArray(parsed?.suggestions) ? parsed.suggestions : [];
    const normalizedSuggestions = rawSuggestions.map((item: any) => ({
      section: item?.section || '',
      case_type:
        String(item?.case_type || '').toLowerCase() === 'positive' ? 'positive' : 'negative',
      description: item?.description || '',
      procedure: item?.procedure || '',
      test_data: item?.test_data || '',
      expected_result: item?.expected_result || '',
      qa_mentor_tip: item?.qa_mentor_tip || '',
    }));

    const rawSummary = parsed?.coverageSummary;
    const coverageSummary = rawSummary
      ? {
          estimatedCoveragePercent: Math.max(
            0,
            Math.min(100, Math.round(Number(rawSummary.estimatedCoveragePercent) || 0))
          ),
          existingPositiveCount: Math.max(0, Math.round(Number(rawSummary.existingPositiveCount) || 0)),
          existingNegativeCount: Math.max(0, Math.round(Number(rawSummary.existingNegativeCount) || 0)),
          coverageNote: typeof rawSummary.coverageNote === 'string' ? rawSummary.coverageNote : '',
        }
      : null;

    return res.json({ suggestions: normalizedSuggestions, coverageSummary });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 3: Auto-generate realistic Test Data for a single selected row
 */
app.post('/api/qa/fill-test-data', async (req, res) => {
  try {
    const { testId, description, procedure, currentTestData, expectedResult } = req.body as {
      testId?: string;
      description?: string;
      procedure?: string;
      currentTestData?: string;
      expectedResult?: string;
    };

    if (!description && !procedure) {
      return res.status(400).json({ error: 'Selected row needs at least a Description or Procedure to generate test data.' });
    }

    const ai = getGenAIClient();
    const prompt = `You are a Senior QA Engineer. Generate realistic, specific Test Data for this single test case so any tester can execute it immediately without guessing values.

Test ID: ${testId || '(none)'}
Description: ${description || '(none)'}
Procedure: ${procedure || '(none)'}
Current Test Data: ${currentTestData || '(empty)'}
Expected Result: ${expectedResult || '(none)'}

Return a clean multi-line test_data string formatted as clear key-value lines or structured bullet inputs (no markdown fences), plus a brief 1-sentence rationale.`;

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a Senior QA Engineer. Provide concrete, copy-paste-ready realistic test data tailored strictly to the test case.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              test_data: {
                type: Type.STRING,
                description: 'Clean multi-line test data string ready to paste into a Google Sheet cell.',
              },
              rationale: {
                type: Type.STRING,
                description: 'One concise sentence explaining why these values cover the scenario well.',
              },
            },
            required: ['test_data', 'rationale'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json(parsed);
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 4: Create structured Test Cases from a User Story + Acceptance Criteria
 * Supports dynamic requirement-driven count ('auto') or an explicit custom count.
 */
app.post('/api/qa/from-user-story', async (req, res) => {
  try {
    const {
      userStory,
      acceptanceCriteria,
      moduleName,
      idPrefix,
      startNumber,
      coverageAreas,
      countMode,
      count,
      existingHeaders,
    } = req.body as {
      userStory?: string;
      acceptanceCriteria?: string;
      moduleName?: string;
      idPrefix?: string;
      startNumber?: number;
      coverageAreas?: string[];
      countMode?: 'auto' | 'custom';
      count?: number;
      existingHeaders?: string[];
    };

    if (!userStory || !userStory.trim()) {
      return res.status(400).json({ error: 'Please enter a user story before generating test cases.' });
    }

    const prefix = (idPrefix || 'TC_').trim();
    const startNum = Number.isFinite(startNumber) && Number(startNumber) > 0 ? Number(startNumber) : 1;
    const isCustomCount = countMode === 'custom' && Number.isFinite(Number(count)) && Number(count) > 0;
    const customCount = isCustomCount ? Math.min(Math.max(Math.round(Number(count)), 1), 50) : null;

    const areas =
      Array.isArray(coverageAreas) && coverageAreas.length > 0
        ? coverageAreas.join(', ')
        : 'Basic Functionality, UI Checks, Positive Functional, Negative Validation, Boundary Values, Role & Permissions, Edge & Async Cases';

    const countDirective = customCount
      ? `Target Number of Test Cases: Generate exactly ${customCount} thorough, non-overlapping test cases.`
      : `Target Number of Test Cases: Automatically determine the exact number of test cases required based on the scope, acceptance criteria, business rules, and selected coverage focus of this user story. Cover every single requirement and branch completely without arbitrary caps or unnecessary filler.`;

    const ai = getGenAIClient();
    const prompt = `You are a Senior QA Engineer creating a comprehensive, immediately executable test suite from a User Story.

Module / Feature: ${moduleName || 'General'}
User Story:
${userStory.trim()}

Acceptance Criteria / Notes:
${acceptanceCriteria?.trim() || '(None provided — infer complete acceptance coverage from the user story)'}

Required Coverage Focus: ${areas}
- When "Basic Functionality" is included, cover core end-to-end workflows, primary user actions, data persistence, and state transitions.
- When "UI Checks" is included, include concrete visual/UX verifications (field labels, placeholders, button enabled/disabled states, inline validation messages, loading/empty states, responsive layout, and keyboard/focus usability).
${countDirective}
Test ID Format: Sequential IDs starting at "${prefix}${String(startNum).padStart(3, '0')}" (e.g., ${prefix}${String(startNum).padStart(3, '0')}, ${prefix}${String(startNum + 1).padStart(3, '0')}, ...)
${existingHeaders?.length ? `Target Sheet Columns: ${existingHeaders.join(', ')}` : ''}

Every test case MUST have clear numbered steps, concrete executable test data (never "valid data" or "enter details"), and an unambiguous expected_result phrased strictly as what the system SHOULD perform (e.g., "The system should ...", "The user should be redirected to ...", "An error message should be displayed...").`;

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a Senior QA Engineer authoring production-ready test cases from user stories. Size the test suite naturally to match the requirement complexity unless a specific count is requested. Every procedure must be numbered, every test_data field must contain realistic concrete sample values, and every expected_result must clearly state what the system SHOULD perform (using "should").',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                test_id: { type: Type.STRING, description: 'Sequential Test ID matching requested prefix.' },
                section: { type: Type.STRING, description: 'Module or feature area.' },
                description: { type: Type.STRING, description: 'Clear "Verify that ..." test case description.' },
                procedure: { type: Type.STRING, description: 'Numbered step-by-step execution procedure separated by \\n.' },
                test_data: { type: Type.STRING, description: 'Concrete realistic sample test data values.' },
                expected_result: {
                  type: Type.STRING,
                  description: 'Specific observable expected outcome stating what the system SHOULD perform (e.g., "The system should ...").',
                },
                category: {
                  type: Type.STRING,
                  description: 'Category such as Basic Functionality, UI Check, Positive, Negative, Boundary, Security/Role, or Edge Case.',
                },
                priority: {
                  type: Type.STRING,
                  description: 'Must be one of: High, Medium, Low.',
                },
                qa_mentor_tip: {
                  type: Type.STRING,
                  description: 'Short note on what defect this test case catches.',
                },
              },
              required: [
                'test_id',
                'section',
                'description',
                'procedure',
                'test_data',
                'expected_result',
                'category',
                'priority',
                'qa_mentor_tip',
              ],
            },
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '[]').trim());
    return res.json({ testCases: Array.isArray(parsed) ? parsed : [] });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 4b: Give suggestions / request additional or refined test cases after generating from a User Story
 */
app.post('/api/qa/story-suggestions', async (req, res) => {
  try {
    const {
      userStory,
      acceptanceCriteria,
      moduleName,
      idPrefix,
      nextNumber,
      existingCases,
      userSuggestion,
      mode,
    } = req.body as {
      userStory?: string;
      acceptanceCriteria?: string;
      moduleName?: string;
      idPrefix?: string;
      nextNumber?: number;
      existingCases?: Array<Record<string, unknown>>;
      userSuggestion?: string;
      mode?: 'append' | 'refine';
    };

    if (!Array.isArray(existingCases) || existingCases.length === 0) {
      return res.status(400).json({ error: 'Generate test cases first before applying suggestions.' });
    }

    const actionMode = mode === 'refine' ? 'refine' : 'append';
    const prefix = (idPrefix || 'TC_').trim();
    const startNum = Number.isFinite(nextNumber) && Number(nextNumber) > 0 ? Number(nextNumber) : existingCases.length + 1;
    const suggestionText = (userSuggestion || '').trim();

    if (actionMode === 'refine' && !suggestionText) {
      return res.status(400).json({ error: 'Enter a suggestion or change request to refine the existing test cases.' });
    }

    const ai = getGenAIClient();
    const prompt =
      actionMode === 'refine'
        ? `You are a Senior QA Engineer refining a drafted test case suite based on a tester's suggestion.

Module / Feature: ${moduleName || 'General'}
Original User Story:
${userStory || '(Not provided)'}

Acceptance Criteria:
${acceptanceCriteria || '(None)'}

Tester's Suggestion / Feedback:
${suggestionText}

Current Drafted Test Cases JSON:
${JSON.stringify(existingCases)}

Apply the tester's suggestion carefully across the suite (update wording, steps, test data, UI checks, or add/split cases as requested while preserving valid existing cases). Return the complete updated list of test cases plus a concise 1-2 sentence summary of what changed.`
        : `You are a Senior QA Engineer reviewing a drafted test case suite and adding follow-up / missing test cases.

Module / Feature: ${moduleName || 'General'}
Original User Story:
${userStory || '(Not provided)'}

Acceptance Criteria:
${acceptanceCriteria || '(None)'}

Current Drafted Test Cases JSON:
${JSON.stringify(existingCases)}

${
  suggestionText
    ? `Tester's Specific Suggestion / Additional Coverage Request:\n${suggestionText}\n\nGenerate ONLY the NEW additional test cases needed to fulfill this suggestion without duplicating existing cases.`
    : `Review the drafted test cases against the user story and suggest ONLY the NEW important missing test cases (e.g., overlooked UI checks, negative flows, boundary inputs, permissions, duplicate/concurrency edge cases) without duplicating existing cases.`
}

Number the new test cases sequentially starting from "${prefix}${String(startNum).padStart(3, '0')}". Return ONLY the new test cases to append plus a concise 1-2 sentence mentor summary explaining the added coverage.`;

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a Senior QA Engineer collaborating with a tester. Produce realistic, concrete, non-duplicate test cases with numbered procedures, real sample test data, and expected_result strictly phrased as what the system SHOULD perform (using "should").',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: '1-2 sentence summary of the suggestions applied or added.',
              },
              testCases: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    test_id: { type: Type.STRING },
                    section: { type: Type.STRING },
                    description: { type: Type.STRING },
                    procedure: { type: Type.STRING },
                    test_data: { type: Type.STRING },
                    expected_result: {
                      type: Type.STRING,
                      description: 'Expected outcome stating what the system SHOULD perform (using "should").',
                    },
                    category: { type: Type.STRING },
                    priority: { type: Type.STRING },
                    qa_mentor_tip: { type: Type.STRING },
                  },
                  required: [
                    'test_id',
                    'section',
                    'description',
                    'procedure',
                    'test_data',
                    'expected_result',
                    'category',
                    'priority',
                    'qa_mentor_tip',
                  ],
                },
              },
            },
            required: ['summary', 'testCases'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json({
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      testCases: Array.isArray(parsed.testCases) ? parsed.testCases : [],
    });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 5: Correct & polish a tester's Actual Result note and suggest Pass/Fail/Blocked status
 */
app.post('/api/qa/polish-actual-result', async (req, res) => {
  try {
    const { testId, description, expectedResult, rawActualResult } = req.body as {
      testId?: string;
      description?: string;
      expectedResult?: string;
      rawActualResult?: string;
    };

    if (!rawActualResult || !rawActualResult.trim()) {
      return res.status(400).json({ error: 'Enter an Actual Result note first so QA AI Mentor can correct or polish it.' });
    }

    const ai = getGenAIClient();
    const prompt = `You are a Senior QA Lead helping a tester write a clear, accurate, bug-report-ready Actual Result.

Test ID: ${testId || '(none)'}
Test Description: ${description || '(none)'}
Expected Result (what the system should perform): ${expectedResult || '(none)'}
Tester's Draft Actual Result:
${rawActualResult.trim()}

Rewrite and correct the Actual Result so it clearly describes WHAT THE SYSTEM CURRENTLY PERFORMS (observed actual behavior during execution — e.g., "Currently, the system displays...", "Clicking Save returns...", "The page redirects to..."). Do NOT use prescriptive "should" phrasing in Actual Result (that belongs in Expected Result). Keep it concise, objective, grammatically clean, and directly comparable to the Expected Result without inventing facts the tester did not observe. Also recommend the matching execution status ("Pass", "Fail", "Blocked", or "Untested") and a 1-sentence note.`;

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a Senior QA Lead. Rewrite tester Actual Results strictly as what the system CURRENTLY performs / actually did during execution (never using "should"). Never invent test observations.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              correctedActualResult: {
                type: Type.STRING,
                description: 'Clean, objective Actual Result describing what the system currently performs during execution (never using "should").',
              },
              suggestedStatus: {
                type: Type.STRING,
                description: 'One of: Pass, Fail, Blocked, Untested.',
              },
              note: {
                type: Type.STRING,
                description: 'Short 1-sentence explanation of the correction and status recommendation.',
              },
            },
            required: ['correctedActualResult', 'suggestedStatus', 'note'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json(parsed);
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 6: Explain a developer-provided test case & description in plain QA terms
 * and convert it into structured, immediately executable QA test case(s).
 */
app.post('/api/qa/explain-dev-testcase', async (req, res) => {
  try {
    const {
      devTestCase,
      devDescription,
      moduleName,
      idPrefix,
      startNumber,
      existingHeaders,
    } = req.body as {
      devTestCase?: string;
      devDescription?: string;
      moduleName?: string;
      idPrefix?: string;
      startNumber?: number;
      existingHeaders?: string[];
    };

    if ((!devTestCase || !devTestCase.trim()) && (!devDescription || !devDescription.trim())) {
      return res.status(400).json({ error: 'Enter the test case or description provided by the developer.' });
    }

    const prefix = (idPrefix || 'TC_').trim();
    const startNum = Number.isFinite(startNumber) && Number(startNumber) > 0 ? Number(startNumber) : 1;
    const ai = getGenAIClient();

    const prompt = `You are a Senior QA Lead translating a developer's test case and technical description for a QA tester.

Module / Feature: ${moduleName || 'General'}
Developer-Provided Test Case / Title:
${devTestCase?.trim() || '(Not provided)'}

Developer-Provided Description / Technical Notes:
${devDescription?.trim() || '(Not provided)'}

${existingHeaders?.length ? `Target Sheet Columns: ${existingHeaders.join(', ')}` : ''}
Test ID Format: Sequential IDs starting at "${prefix}${String(startNum).padStart(3, '0')}".

Provide:
1. plainEnglishSummary: A crystal-clear, jargon-free explanation of what the developer built or changed and why this test matters.
2. whatToVerify: 3-6 concise, practical verification checkpoints for the tester.
3. keyTermsExplained: Decode any technical/developer terms, acronyms, APIs, or implementation details mentioned into plain QA language.
4. risksAndWatchouts: 2-4 regression risks, UI side effects, or edge cases the tester should watch closely.
5. testCases: Convert the developer's input into the appropriate number of structured, immediately executable QA test cases (with concrete sample test_data, numbered steps, clear expected_result phrased strictly as what the system SHOULD perform using "should", and leave actual_result empty for the tester to record what the system currently performs during execution).`;

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a Senior QA Lead bridging engineering and QA. Explain technical developer notes clearly in plain language and produce structured, immediately executable test cases. Every expected_result MUST state what the system SHOULD perform (using "should").',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              plainEnglishSummary: {
                type: Type.STRING,
                description: 'Clear 2-4 sentence plain-English explanation of the developer test case and description.',
              },
              whatToVerify: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Concrete bullet points of what the tester should check.',
              },
              keyTermsExplained: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    meaning: { type: Type.STRING },
                  },
                  required: ['term', 'meaning'],
                },
                description: 'Technical or developer terms explained in simple QA language.',
              },
              risksAndWatchouts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Edge cases, regression risks, or subtle failure points to watch.',
              },
              testCases: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    test_id: { type: Type.STRING },
                    section: { type: Type.STRING },
                    description: { type: Type.STRING },
                    procedure: { type: Type.STRING },
                    test_data: { type: Type.STRING },
                    expected_result: {
                      type: Type.STRING,
                      description: 'Expected outcome stating what the system SHOULD perform (using "should").',
                    },
                    category: { type: Type.STRING },
                    priority: { type: Type.STRING },
                    qa_mentor_tip: { type: Type.STRING },
                  },
                  required: [
                    'test_id',
                    'section',
                    'description',
                    'procedure',
                    'test_data',
                    'expected_result',
                    'category',
                    'priority',
                    'qa_mentor_tip',
                  ],
                },
              },
            },
            required: [
              'plainEnglishSummary',
              'whatToVerify',
              'keyTermsExplained',
              'risksAndWatchouts',
              'testCases',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json(parsed);
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QA AI Mentor server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
