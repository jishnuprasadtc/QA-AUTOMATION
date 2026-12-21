import fs from 'node:fs/promises';
import path from 'node:path';
import PptxGenJS from 'pptxgenjs';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'demo-kit');
const DOCX_PATH = path.join(OUT_DIR, 'QA_AI_Mentor_Project_Documentation.docx');
const PPTX_PATH = path.join(OUT_DIR, 'QA_AI_Mentor_Demo_Deck.pptx');

const APP_DEV_URL = 'https://ais-dev-oku2h2ifwdty3tarm7chge-1019484397191.asia-east1.run.app';
const APP_SHARED_URL = 'https://ais-pre-oku2h2ifwdty3tarm7chge-1019484397191.asia-east1.run.app';
const ADMIN_EMAIL = 'tcjishnuprasad@gmail.com';
const FIRESTORE_DB_ID = 'ai-studio-qaaimentor-2bb091bc-9c81-4058-8698-c18b66327c49';

// Brand Palette (no # prefix for pptxgenjs / docx hex strings)
const C = {
  indigo: '3730A3',
  indigoDark: '1E1B4B',
  indigoSoft: 'EEF2FF',
  indigoBorder: 'C7D2FE',
  ink: '18181B',
  zinc: '52525B',
  muted: '71717A',
  border: 'E4E4E7',
  surface: 'FAFAF9',
  white: 'FFFFFF',
  emerald: '059669',
  emeraldBg: 'ECFDF5',
  rose: 'DC2626',
  roseBg: 'FEF2F2',
  amber: 'D97706',
  amberBg: 'FFFBEB',
  slate: '334155',
};

// ===================== WORD DOCUMENT BUILDER =====================

const borderHairline = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: C.border,
};

const tableBorders = {
  top: borderHairline,
  bottom: borderHairline,
  left: borderHairline,
  right: borderHairline,
  insideHorizontal: borderHairline,
  insideVertical: borderHairline,
};

function docH1(text: string): Paragraph {
  return new Paragraph({
    text,
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 320, after: 140 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 12, color: C.indigo, space: 4 },
    },
  });
}

function docH2(text: string): Paragraph {
  return new Paragraph({
    text,
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 220, after: 90 },
  });
}

function docP(text: string, opts?: { bold?: boolean; muted?: boolean; after?: number }): Paragraph {
  return new Paragraph({
    spacing: { after: opts?.after ?? 110, line: 276 },
    children: [
      new TextRun({
        text,
        bold: opts?.bold,
        color: opts?.muted ? C.muted : C.ink,
        size: 21,
        font: 'Calibri',
      }),
    ],
  });
}

function docBullet(lead: string, body: string): Paragraph {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { after: 70, line: 264 },
    children: [
      new TextRun({ text: lead, bold: true, color: C.ink, size: 20, font: 'Calibri' }),
      new TextRun({ text: body, color: C.zinc, size: 20, font: 'Calibri' }),
    ],
  });
}

function docCallout(title: string, body: string, fillHex = C.indigoSoft, accentHex = C.indigo): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE },
      right: { style: BorderStyle.NONE },
      bottom: { style: BorderStyle.NONE },
      left: { style: BorderStyle.SINGLE, size: 24, color: accentHex },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: fillHex },
            margins: { top: 140, bottom: 140, left: 200, right: 180 },
            children: [
              new Paragraph({
                spacing: { after: 60 },
                children: [
                  new TextRun({ text: title, bold: true, color: accentHex, size: 21, font: 'Calibri' }),
                ],
              }),
              new Paragraph({
                spacing: { after: 0, line: 264 },
                children: [
                  new TextRun({ text: body, color: C.ink, size: 19, font: 'Calibri' }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function docTable(headers: string[], rows: string[][], colWidthsPercent?: number[]): Table {
  const widths = colWidthsPercent || headers.map(() => Math.floor(100 / headers.length));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: tableBorders,
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map(
          (h, idx) =>
            new TableCell({
              width: { size: widths[idx], type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: C.indigoDark },
              margins: { top: 110, bottom: 110, left: 130, right: 130 },
              children: [
                new Paragraph({
                  spacing: { after: 0 },
                  children: [
                    new TextRun({ text: h, bold: true, color: C.white, size: 19, font: 'Calibri' }),
                  ],
                }),
              ],
            })
        ),
      }),
      ...rows.map(
        (r, rIdx) =>
          new TableRow({
            children: r.map(
              (cellText, cIdx) =>
                new TableCell({
                  width: { size: widths[cIdx], type: WidthType.PERCENTAGE },
                  shading: {
                    type: ShadingType.CLEAR,
                    fill: rIdx % 2 === 1 ? C.surface : C.white,
                  },
                  margins: { top: 95, bottom: 95, left: 130, right: 130 },
                  children: [
                    new Paragraph({
                      spacing: { after: 0, line: 240 },
                      children: [
                        new TextRun({
                          text: cellText,
                          bold: cIdx === 0,
                          color: cIdx === 0 ? C.ink : C.zinc,
                          size: 18,
                          font: 'Calibri',
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
      ),
    ],
  });
}

async function buildDocx(): Promise<void> {
  const doc = new Document({
    creator: 'QA AI Mentor',
    title: 'QA AI Mentor — Project Documentation & Monday Demo Guide',
    description: 'Comprehensive architecture, feature breakdown, security model, and live demo playbook.',
    styles: {
      default: {
        document: {
          run: { font: 'Calibri', size: 21, color: C.ink },
        },
        heading1: {
          run: { font: 'Calibri', size: 30, bold: true, color: C.indigoDark },
        },
        heading2: {
          run: { font: 'Calibri', size: 24, bold: true, color: C.indigo },
        },
      },
    },
    sections: [
      // COVER PAGE
      {
        properties: {
          page: { margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 } },
        },
        children: [
          new Paragraph({ spacing: { before: 1400, after: 120 }, children: [] }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.NONE },
              right: { style: BorderStyle.NONE },
              bottom: { style: BorderStyle.NONE },
              left: { style: BorderStyle.SINGLE, size: 36, color: C.indigo },
            },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    shading: { type: ShadingType.CLEAR, fill: C.indigoDark },
                    margins: { top: 520, bottom: 520, left: 420, right: 420 },
                    children: [
                      new Paragraph({
                        spacing: { after: 140 },
                        children: [
                          new TextRun({
                            text: 'PROJECT DOCUMENTATION & DEMO PLAYBOOK',
                            bold: true,
                            color: C.indigoBorder,
                            size: 20,
                            font: 'Calibri',
                          }),
                        ],
                      }),
                      new Paragraph({
                        spacing: { after: 180 },
                        children: [
                          new TextRun({
                            text: 'QA AI Mentor',
                            bold: true,
                            color: C.white,
                            size: 64,
                            font: 'Calibri',
                          }),
                        ],
                      }),
                      new Paragraph({
                        spacing: { after: 60, line: 320 },
                        children: [
                          new TextRun({
                            text: 'A Unified, Cloud-Backed Senior QA Workbench for Test Suites, Live Google Sheets Sync, Defect Tracking, Senior QA Sign-Off, AI-Assisted Reviews, and Playwright Automation.',
                            color: 'E0E7FF',
                            size: 24,
                            font: 'Calibri',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          new Paragraph({ spacing: { before: 900, after: 200 }, children: [] }),
          docTable(
            ['Detail', 'Value'],
            [
              ['Prepared For', 'Monday Stakeholder & Team Live Demo'],
              ['Primary Role / Admin', ADMIN_EMAIL],
              ['Shared App URL', APP_SHARED_URL],
              ['Development Preview URL', APP_DEV_URL],
              ['Cloud Database', `Firebase Firestore (${FIRESTORE_DB_ID})`],
              ['Core AI Engine', 'Gemini (gemini-4-hydrogen with automatic fallback to gemini-3.5-flash-lite)'],
              ['Document Date', 'December 2026'],
            ],
            [30, 70]
          ),
          new Paragraph({
            spacing: { before: 600 },
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'Internal Demo & Architecture Reference — QA AI Mentor',
                italics: true,
                color: C.muted,
                size: 18,
              }),
            ],
          }),
        ],
      },
      // BODY CONTENT
      {
        properties: {
          page: { margin: { top: 960, right: 960, bottom: 960, left: 960 } },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: C.border, space: 4 } },
                children: [
                  new TextRun({
                    text: 'QA AI Mentor  |  Project Documentation & Monday Demo Guide',
                    color: C.muted,
                    size: 16,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                border: { top: { style: BorderStyle.SINGLE, size: 4, color: C.border, space: 4 } },
                children: [
                  new TextRun({ text: 'Page ', color: C.muted, size: 16 }),
                  new TextRun({ children: [PageNumber.CURRENT], color: C.muted, size: 16 }),
                  new TextRun({ text: ' of ', color: C.muted, size: 16 }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], color: C.muted, size: 16 }),
                ],
              }),
            ],
          }),
        },
        children: [
          // 1. Executive Summary
          docH1('1. Executive Summary'),
          docP(
            'QA AI Mentor is an all-in-one, responsive Senior QA workbench built for manual and automation testers. It connects directly to Google Sheets, Redmine issue tracking, Firebase Cloud Firestore, Gemini AI, and Playwright—eliminating fragmented copy-paste workflows and giving QA teams a single source of truth from requirement analysis through release sign-off.'
          ),
          docCallout(
            '30-Second Elevator Pitch',
            '“Instead of juggling spreadsheets, Redmine tickets, Word specs, chat threads, and Playwright repos separately, QA AI Mentor unites the full QA lifecycle: import existing sheets with results, generate and review atomic test cases with AI, execute runs with weighted pass rates, log linked defects with Redmine URLs, collect Senior QA sign-off, and export clean updates straight back to Google Sheets.”'
          ),
          new Paragraph({ spacing: { after: 120 }, children: [] }),
          docH2('Key Problems Solved'),
          docBullet('Fragmented Workflows: ', 'Unifies test design, execution, defect tracking, docs, and automation in one workspace.'),
          docBullet('Manual Re-Typing & Stale Sheets: ', 'Bidirectional Google Sheets sync pulls existing cases, statuses, actual results, evidence, and Redmine links—and pushes updates back cleanly.'),
          docBullet('Inconsistent Test Quality: ', 'AI Mentor reviews rows against senior standards, highlights missing positive/negative coverage, and enforces unique Test IDs.'),
          docBullet('Distorted Release Metrics: ', 'Uses weighted pass rates across scored executions (Pass / Fail / Blocked) instead of misleading averages or 0% unexecuted runs.'),
          docBullet('Weak Senior QA Governance: ', 'Rule-enforced sign-off lets Senior QA Admins inspect runs, comment on suites, and approve or request changes without altering tester data.'),

          // 2. Architecture & Stack
          docH1('2. Architecture & Technology Stack'),
          docP(
            'The platform uses a clean full-stack TypeScript architecture separating client-side Google Workspace OAuth and Firestore persistence from server-side AI orchestration, document processing, and email delivery.'
          ),
          docTable(
            ['Layer', 'Technology', 'Responsibility'],
            [
              ['Frontend SPA', 'React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide, Motion', 'Responsive 3-pane workspace, persistent desktop sidebar, mobile slide-over drawer, accessible inline confirmations.'],
              ['Backend Server', 'Node.js + Express (server.ts, port 3000) + WebSockets (ws)', 'Serves /api/* routes, manages persistent auth sessions, parses uploads (multer), sends SMTP emails (nodemailer), proxies Gemini Live WebSockets.'],
              ['AI Orchestration', '@google/genai SDK (server-side only)', 'Primary model gemini-4-hydrogen with exponential-backoff retries and automatic fallback to gemini-3.5-flash-lite. AI Lab also supports gemini-4-neon, gemini-4-carbon, and v1beta TTS/Transcribe/Live APIs.'],
              ['Database & Auth', 'Firebase Auth + Cloud Firestore', 'Verified Google sign-in, tiered Owner + Senior QA Admin RBAC, strict schema & field-level rules across 10 collections/documents.'],
              ['Google Workspace', 'Client-side OAuth (spreadsheets, drive.metadata.readonly)', 'Lists Drive spreadsheets, opens tabs, writes formatted AI suggestions/test data, and performs bidirectional sync with Test Suites & Runs.'],
              ['Files & Exports', 'SheetJS (xlsx), JSZip, jsPDF + AutoTable', 'Parses .csv, .xlsx, .xls, .docx, .pptx, .pdf files and exports suites, suggestions, defects, and reports to CSV, Excel, and PDF.'],
              ['E2E Automation', 'Playwright (@playwright/test)', 'Generates ready-to-run .spec.ts scripts from screenshots/recordings and provides an in-app Playwright Docs browser.'],
            ],
            [20, 34, 46]
          ),
          new Paragraph({ spacing: { after: 100 }, children: [] }),
          docH2('Request & Resilience Flow'),
          docBullet('Client → Firestore: ', 'Direct real-time persistence governed by firestore.rules (default-deny safety net).'),
          docBullet('Client → Google Sheets: ', 'User-consented OAuth access token calls Google Sheets & Drive APIs directly from the browser.'),
          docBullet('Client → Express → Gemini: ', 'All AI API keys stay strictly on the server; transient 429/500/502/503/504 errors auto-retry and fall back smoothly to gemini-3.5-flash-lite.'),

          new Paragraph({ children: [new PageBreak()] }),

          // 3. Complete Feature Modules
          docH1('3. Complete Module-by-Module Guide'),
          docP('The application organizes 11 focused destinations into three sidebar groups: Workspace, Standards & Learning, and Administration (admin-only).'),

          docTable(
            ['Group', 'Module', 'Primary Capabilities'],
            [
              ['Workspace', 'Dashboard', 'Live summary of Test Suites & Runs (weighted pass rate, open defects, pending sign-offs), Redmine issue progress, active Sheet shortcut, saved AI work counts, and alert email settings.'],
              ['Workspace', 'Test Suites & Runs', 'Built-in Suites CRUD (up to 150 cases/suite, unique IDs), Execution Runner (Pass/Fail/Blocked/Skipped/Not Run, evidence, screenshots, Sync +N New, unsaved warnings), weighted Release Summary, Defect Log with Redmine links, Senior QA sign-off, and Google Sheets bidirectional sync.'],
              ['Workspace', 'Redmine Issues', 'Assigned testing ticket tracker (issueKey, URL, status, 0–100% progress, priority, due date, notes) with SMTP pending-issue summary email alerts.'],
              ['Workspace', 'Sheets QA Workbench', '3-pane live spreadsheet grid paired with the AI Mentor Panel: Review (scores & rewrites), User Story/Doc → Test Cases, Missing Scenario Suggestions (#C6EFCE green tab), Fill Test Data, Dev Handoff explanations, and Actual Result polishing with Write Confirmation.'],
              ['Workspace', 'Media & E2E', 'Upload UI screenshots or recordings to detect UI/functional/validation/a11y checks, generate atomic test cases, produce Playwright .spec.ts files, save specs to disk, and track history in Firestore.'],
              ['Workspace', 'Playwright Docs', 'Built-in search, page loader, and AI summarizer for official Playwright documentation.'],
              ['Workspace', 'AI Agent', 'Context-aware QA mentor chat grounded in your active spreadsheet and selected rows, enhanced with voice input (STT) and spoken replies (Gemini TTS).'],
              ['Standards', 'AI Lab', '5 multi-modal tools with cloud history: Gemini Chatbot, Deep Research (autonomous web agent), Live Voice (WebSocket call), Transcribe Audio (mic/file), and Analyze Docs (PDF/DOCX/XLSX/PPTX).'],
              ['Standards', 'QA Hub', '8-tab customizable team playbook: Matrix & RTM, Checklists, Examples (Good vs. Bad), Bug & Design, Playwright, Sandbox, Pre-Review Gate, and Senior Review panel.'],
              ['Standards', 'Manual Docs', '17 curated industry references (SmartBear TestComplete, ISTQB CTFL v4.0, OWASP WSTG & API Top 10, TestRail, Azure Test Plans, Ministry of Testing, BrowserStack, Postman, Playwright, MDN, W3C WAI, web.dev) with search, bookmarks, read tracking, notes, and custom entries.'],
              ['Admin', 'Users Table', 'Admin-only roster of registered users powering the cross-team Member Switcher in QA Hub and Test Suites & Runs.'],
            ],
            [15, 22, 63]
          ),

          // 4. Google Sheets Bidirectional Sync Deep Dive
          docH1('4. Google Sheets Integration & Parser Accuracy'),
          docP(
            'A major upgrade in this release enables seamless bidirectional sync between existing Google Sheets and the built-in Test Suites & Runs database.'
          ),
          docH2('Importing Existing Sheets Into Test Suites & Runs'),
          docBullet('3 Flexible Sources: ', 'Pull directly from the Open Sheet already active in Sheets QA, browse searchable Google Drive files, or paste any Google Sheets URL/ID with a live tab selector (never assumes “Sheet1”).'),
          docBullet('Smart Header Scanner: ', 'Automatically scans the first 10 rows to skip title/banner rows and locate the real table header.'),
          docBullet('Negative Header Exclusions: ', 'Avoids false column matches—for example, excludes “Bug ID”, “Defect ID”, and “User ID” from Test ID, and excludes “Date/Updated/Created” from Test Data.'),
          docBullet('Full Execution Hydration: ', 'Reads existing Status (Pass/Fail/Blocked/Skipped/Not Run), Actual Result, Evidence Note, Evidence URL, and Redmine URL columns.'),
          docBullet('Automated Run & Defect Creation: ', 'Import preview offers one-click checkboxes to create an Execution Run with pre-filled results AND automatically log all Failed rows into the Defect Log with linked defect IDs.'),
          docBullet('Destination Control & Caps: ', 'Choose Create New Suite, Append, or Replace; enforces the 150-case Firestore cap and reports exact added and dropped counts.'),

          docH2('Exporting Suites & Runs Back to Google Sheets'),
          docBullet('Existing or New Sheet: ', 'Writes to a dedicated tab in your currently open Google Sheet, or creates a brand-new Google Sheet automatically if none is open.'),
          docBullet('Safe Clean Overwrite: ', 'Expands grid capacity if needed, clears stale trailing rows when overwriting a smaller export, applies bold amber headers, and auto-resizes columns.'),
          docBullet('Direct Link Access: ', 'Displays an inline clickable “Open in Google Sheets” confirmation link (never relies on blocked popup windows).'),

          new Paragraph({ children: [new PageBreak()] }),

          // 5. Security, RBAC & Data Model
          docH1('5. Cloud Security, Data Model & RBAC'),
          docP(
            'All cloud records are stored per user under /users/{userId}/... inside Cloud Firestore with a global default-deny rule. Every write requires an email-verified Firebase user, strict field allow-lists (hasAll / hasOnly), immutable ownership/timestamps, and bounded array/string limits.'
          ),
          docTable(
            ['Collection / Doc', 'Owner Permissions', 'Senior QA Admin', 'Key Rule Safeguards'],
            [
              ['users/{uid}', 'Get, Create, Update (profile/alert keys)', 'Get, List', 'Valid email regex; immutable uid & createdAt; delete blocked.'],
              ['testSuites/{id}', 'Full CRUD (can reset sign-off to pending)', 'Get, List, Update review fields only', 'Max 150 cases, 50 comments; owner cannot self-approve.'],
              ['testRuns/{id}', 'Full CRUD', 'Read-only (Get, List)', 'Max 150 results; integer counts (0–150); passRate 0–100.'],
              ['defects/{id}', 'Full CRUD', 'Read-only (Get, List)', 'Severity/Priority/Status enums; validated http(s) URLs.'],
              ['qaHub/content', 'Get, Create, Full Update', 'Get, Update senior notes only', 'Bounded list sizes; admins edit suggestions & updates only.'],
              ['redmineIssues/{id}', 'Full CRUD', 'No access (private)', 'Valid URL, 0–100% progress integer, status enum.'],
              ['mediaUploads/{id}', 'Full CRUD', 'No access (private)', 'Max 20 files, 50 checks, 100 cases, 60 KB spec.'],
              ['aiLabRecords/{id}', 'Full CRUD', 'No access (private)', 'Kind enum (chat/research/doc/transcript); payload cap.'],
              ['workspace/state & savedTestWork/current', 'Get, Create, Update', 'No access (private)', 'Compact prefs and saved AI work; delete blocked.'],
            ],
            [24, 24, 21, 31]
          ),
          new Paragraph({ spacing: { after: 100 }, children: [] }),
          docCallout(
            'Key Security Highlights',
            '• GEMINI_API_KEY and SMTP passwords exist exclusively on the Express backend — never sent to the browser.\n• Zero window.alert / window.confirm / window.open dialogs across the UI.\n• Google OAuth tokens remain client-side only for user-consented Drive/Sheets actions.\n• Pending defect link targets are cleared cleanly when cancelling forms so defects never link to the wrong failed step.',
            C.emeraldBg,
            C.emerald
          ),

          // 6. Recent Bug Fixes & Accuracy Improvements
          docH1('6. Key Accuracy & Reliability Upgrades'),
          docBullet('Weighted Release Pass Rate: ', 'Release Summary and Dashboard calculate Pass Rate strictly from scored executions (Pass + Fail + Blocked), displaying “—” when zero cases are scored.'),
          docBullet('In-Progress Run Sync: ', 'Runner includes a “Sync +N New” button to pull newly added suite cases into an active run without losing recorded steps.'),
          docBullet('Unsaved-Changes Protection: ', 'Switching runs while edits are unsaved shows a sticky amber banner and inline Discard/Stay confirmation.'),
          docBullet('Duplicate Test ID & Limit Guards: ', 'Manual case creation, edits, and CSV/Excel/Sheets imports validate unique Test IDs and accurately report truncated counts above 150 cases.'),
          docBullet('Evidence URL Validation: ', 'Rejects invalid URLs up front before save instead of silently stripping them.'),
          docBullet('Memory Cleanup: ', 'Revokes temporary screenshot preview object URLs on replacement and unmount.'),
          docBullet('Verified Quality Gates: ', 'Passed both full production build (vite build) and strict TypeScript check (tsc --noEmit) with zero errors; /api/health returns HTTP 200.'),

          // 7. Monday Demo Script
          docH1('7. Monday Live Demo Script (15 Minutes)'),
          docH2('Pre-Demo Checklist (10 Minutes Before Presenting)'),
          docBullet('Sign in: ', `Log in with the verified Senior QA Admin account (${ADMIN_EMAIL}).`),
          docBullet('Prepare sample data: ', 'Keep the included sample_demo_test_suite.csv ready (or import it into a Google Sheet first) so Pass, Fail, Blocked, and Redmine columns show real hydration live.'),
          docBullet('Prepare AI inputs: ', 'Keep one short user story (3–4 lines) and one UI screenshot ready on your desktop.'),
          docBullet('Warm up the tab: ', 'Open the Shared App URL and confirm your Google Sheets session is connected before screen sharing.'),

          docH2('Timed Walkthrough Table'),
          docTable(
            ['Time', 'Screen', 'What to Show & Key Talking Point'],
            [
              ['0:00 – 1:30', 'Dashboard', 'Frame the problem (scattered QA tools) and show live cards: Test Suites weighted pass rate, Redmine issues, active Sheet shortcut, and saved AI work.'],
              ['1:30 – 4:30', 'Test Suites → Import Google Sheet', 'Open Import Google Sheet → show smart preview (header scan, Pass/Fail counts, warnings) → keep Create Execution Run + Log Failed rows as Defects checked → import!'],
              ['4:30 – 6:30', 'Execution Runner & Defects', 'Review hydrated Pass/Fail/Blocked counts, show “Sync +N New” and evidence URL validation, click Log Defect on a failure with Redmine link, and click To Sheets to export cleanly.'],
              ['6:30 – 8:00', 'Suites & Senior QA Sign-Off', 'Switch to Senior QA Review (and Member Switcher if another user exists), post a comment, set Approved / Changes Requested, and explain Firestore RBAC protection.'],
              ['8:00 – 10:00', 'Sheets QA Workbench', 'Show the 3-pane grid + AI Mentor: Review scores/rewrites, Story → Test Cases, or Missing Scenarios. Emphasize the Write Confirm preview before editing any cell.'],
              ['10:00 – 11:30', 'Media & E2E + AI Lab', 'Drop a screenshot to generate Playwright .spec.ts code, then briefly show AI Lab (Chatbot, Deep Research, Live Voice, Transcribe Audio, Analyze Docs).'],
              ['11:30 – 12:30', 'QA Hub & Manual Docs', 'Highlight the 8-tab team QA playbook (+ Senior Review) and 17 curated industry docs (SmartBear, ISTQB, OWASP, TestRail, Postman, Playwright, WCAG).'],
              ['12:30 – 15:00', 'Q&A', 'Address stakeholder questions using Section 8 below.'],
            ],
            [16, 26, 58]
          ),

          // 8. Stakeholder Q&A
          docH1('8. Stakeholder Q&A Cheat Sheet'),
          docTable(
            ['Anticipated Question', 'Crisp Demo Answer'],
            [
              ['Why keep both Google Sheets and Firestore?', 'Sheets works for legacy work and quick sharing; Firestore adds structured execution runs, defect linkage, weighted release metrics, RBAC sign-off, and auditability. Bidirectional sync gives both with zero lock-in.'],
              ['Can a tester overwrite a Senior QA approval?', 'No. Firestore rules explicitly block owners from setting approved status or editing seniorComments/reviewedBy, while Senior QAs can only update review fields—never delete tester cases.'],
              ['What if Gemini is busy during a demo or sprint?', 'Backend AI routes auto-retry transient errors with exponential backoff and fall back seamlessly from gemini-4-hydrogen to gemini-3.5-flash-lite.'],
              ['Could AI accidentally corrupt our live sheet?', 'Never. Every cell write shows an A1 confirmation preview first, and suite/run exports cleanly clear stale trailing rows while preserving header formatting.'],
              ['Does it work on mobile and tablets?', 'Yes—persistent desktop sidebar switches to a slide-over drawer on mobile/tablet, with dropdown tab selectors, touch-friendly controls, and adaptive grids.'],
              ['How are API keys and secrets protected?', 'GEMINI_API_KEY and SMTP credentials reside strictly on the Express backend and are never exposed to the browser bundle.'],
            ],
            [36, 64]
          ),
        ],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  await fs.writeFile(DOCX_PATH, buffer);
}

// ===================== POWERPOINT DECK BUILDER =====================

function addSlideHeader(
  slide: PptxGenJS.Slide,
  kicker: string,
  title: string,
  slideNum: number,
  totalSlides: number
) {
  // Subtle top indigo rule
  slide.addShape('rect', {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.08,
    fill: { color: C.indigo },
  });
  slide.addText(kicker.toUpperCase(), {
    x: 0.65,
    y: 0.32,
    w: 10.5,
    h: 0.28,
    fontFace: 'Calibri',
    fontSize: 10,
    bold: true,
    color: C.indigo,
    charSpacing: 1.5,
  });
  slide.addText(title, {
    x: 0.65,
    y: 0.56,
    w: 11.8,
    h: 0.56,
    fontFace: 'Calibri',
    fontSize: 27,
    bold: true,
    color: C.indigoDark,
  });
  // Divider line
  slide.addShape('rect', {
    x: 0.65,
    y: 1.18,
    w: 12.03,
    h: 0.015,
    fill: { color: C.border },
  });
  // Footer
  slide.addText('QA AI Mentor  |  Monday Live Demo', {
    x: 0.65,
    y: 7.08,
    w: 6,
    h: 0.28,
    fontFace: 'Calibri',
    fontSize: 9,
    color: C.muted,
  });
  slide.addText(`${slideNum} / ${totalSlides}`, {
    x: 11.4,
    y: 7.08,
    w: 1.28,
    h: 0.28,
    align: 'right',
    fontFace: 'Calibri',
    fontSize: 9,
    bold: true,
    color: C.muted,
  });
}

function addCard(
  slide: PptxGenJS.Slide,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  body: string,
  accentHex = C.indigo,
  fillHex = C.white
) {
  slide.addShape('roundRect', {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: fillHex },
    line: { color: C.border, width: 1 },
  });
  slide.addShape('rect', {
    x,
    y: y + 0.16,
    w: 0.07,
    h: h - 0.32,
    fill: { color: accentHex },
  });
  slide.addText(title, {
    x: x + 0.24,
    y: y + 0.18,
    w: w - 0.38,
    h: 0.36,
    fontFace: 'Calibri',
    fontSize: 15,
    bold: true,
    color: C.ink,
  });
  slide.addText(body, {
    x: x + 0.24,
    y: y + 0.56,
    w: w - 0.38,
    h: h - 0.72,
    fontFace: 'Calibri',
    fontSize: 11.5,
    color: C.zinc,
    valign: 'top',
    lineSpacingMultiple: 1.22,
  });
}

async function buildPptx(): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
  pptx.author = 'QA AI Mentor';
  pptx.company = 'QA AI Mentor';
  pptx.title = 'QA AI Mentor — Monday Live Demo Deck';
  pptx.subject = 'End-to-End QA Workbench, Google Sheets Sync, AI Review & Playwright Automation';

  const TOTAL = 14;

  // SLIDE 1: Hero Cover
  {
    const s = pptx.addSlide();
    s.background = { color: C.indigoDark };
    s.addShape('rect', { x: 0, y: 0, w: 0.28, h: 7.5, fill: { color: C.indigo } });
    s.addShape('roundRect', {
      x: 0.95,
      y: 1.65,
      w: 3.1,
      h: 0.42,
      rectRadius: 0.2,
      fill: { color: C.indigo },
    });
    s.addText('MONDAY LIVE DEMO DECK', {
      x: 0.95,
      y: 1.65,
      w: 3.1,
      h: 0.42,
      align: 'center',
      valign: 'middle',
      fontFace: 'Calibri',
      fontSize: 10.5,
      bold: true,
      color: C.white,
      charSpacing: 1.4,
    });
    s.addText('QA AI Mentor', {
      x: 0.95,
      y: 2.28,
      w: 11.2,
      h: 1.15,
      fontFace: 'Calibri',
      fontSize: 58,
      bold: true,
      color: C.white,
    });
    s.addText(
      'Unified Senior QA Workbench for Test Suites, Live Google Sheets Sync,\nDefect Tracking, Senior Sign-Off, AI Reviews & Playwright Automation',
      {
        x: 0.95,
        y: 3.45,
        w: 9.8,
        h: 1.0,
        fontFace: 'Calibri',
        fontSize: 20,
        color: 'E0E7FF',
        lineSpacingMultiple: 1.3,
      }
    );
    // Right subtle geometric accent cards
    s.addShape('roundRect', {
      x: 9.85,
      y: 1.8,
      w: 2.75,
      h: 1.05,
      rectRadius: 0.1,
      fill: { color: '2E2A72' },
      line: { color: '4F46E5', width: 1 },
    });
    s.addText('11 Modules', {
      x: 10.05,
      y: 1.98,
      w: 2.35,
      h: 0.36,
      fontFace: 'Calibri',
      fontSize: 20,
      bold: true,
      color: C.white,
    });
    s.addText('End-to-end QA lifecycle', {
      x: 10.05,
      y: 2.36,
      w: 2.35,
      h: 0.3,
      fontFace: 'Calibri',
      fontSize: 11,
      color: 'C7D2FE',
    });

    s.addShape('roundRect', {
      x: 9.85,
      y: 3.05,
      w: 2.75,
      h: 1.05,
      rectRadius: 0.1,
      fill: { color: '2E2A72' },
      line: { color: '4F46E5', width: 1 },
    });
    s.addText('2-Way Sync', {
      x: 10.05,
      y: 3.23,
      w: 2.35,
      h: 0.36,
      fontFace: 'Calibri',
      fontSize: 20,
      bold: true,
      color: C.white,
    });
    s.addText('Google Sheets ↔ Cloud DB', {
      x: 10.05,
      y: 3.61,
      w: 2.35,
      h: 0.3,
      fontFace: 'Calibri',
      fontSize: 11,
      color: 'C7D2FE',
    });

    s.addShape('rect', { x: 0.95, y: 5.55, w: 11.6, h: 0.015, fill: { color: '4338CA' } });
    s.addText(`Senior QA Admin: ${ADMIN_EMAIL}   •   Stack: React 19 · Express · Gemini AI · Firebase · Playwright`, {
      x: 0.95,
      y: 5.8,
      w: 11.6,
      h: 0.36,
      fontFace: 'Calibri',
      fontSize: 12,
      color: 'C7D2FE',
    });
    s.addText(APP_SHARED_URL, {
      x: 0.95,
      y: 6.22,
      w: 11.6,
      h: 0.32,
      fontFace: 'Calibri',
      fontSize: 10.5,
      color: 'A5B4FC',
    });
    s.addNotes(
      'Welcome everyone! Today I’m demoing QA AI Mentor — a unified Senior QA workbench designed to eliminate manual copy-pasting between Google Sheets, Redmine, docs, AI chats, and Playwright scripts. Let’s spend 15 minutes walking through the real workflow end-to-end.'
    );
  }

  // SLIDE 2: The QA Challenge
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Context & Motivation', 'Why Traditional QA Workflows Break Down', 2, TOTAL);

    addCard(
      s,
      0.65,
      1.6,
      5.8,
      2.25,
      '1. Fragmented Tools & Context Switching',
      'Test cases live in Google Sheets, tickets in Redmine, requirements in PDFs/Word docs, feedback in chat threads, and automation in separate repos. Teams waste hours copying data between tabs.',
      C.rose
    );
    addCard(
      s,
      6.88,
      1.6,
      5.8,
      2.25,
      '2. Manual Effort & Missed Edge Cases',
      'Writing atomic positive, negative, boundary, and security scenarios under tight sprint deadlines leads to inconsistent test quality and gaps discovered only after release.',
      C.amber
    );
    addCard(
      s,
      0.65,
      4.15,
      5.8,
      2.25,
      '3. Weak Execution & Metric Accuracy',
      'Spreadsheet trackers lack structured execution runs, defect linkage, evidence validation, and weighted pass rates—unexecuted runs easily skew status reports to look green or 0%.',
      C.indigo
    );
    addCard(
      s,
      6.88,
      4.15,
      5.8,
      2.25,
      '4. No Protected Senior QA Sign-Off',
      'Without role-based review controls, feedback gets lost in comments and approved suites can be silently edited without re-verification or audit history.',
      C.slate
    );
    s.addNotes(
      'Before jumping into features, here are the four everyday pain points we built this app to solve: fragmented tools, missed coverage under deadline pressure, unreliable spreadsheet metrics, and missing Senior QA sign-off controls.'
    );
  }

  // SLIDE 3: Unified Solution Lifecycle
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Product Vision', 'One Unified QA Lifecycle — Start to Release', 3, TOTAL);

    const steps = [
      { n: '01', title: 'Import or Generate', desc: 'Pull existing Google Sheets / CSV / Excel or generate cases from Stories & Docs', color: C.indigo },
      { n: '02', title: 'AI Quality Review', desc: 'Score clarity, fill test data, catch missing negative & edge scenarios', color: '4F46E5' },
      { n: '03', title: 'Execute Runs', desc: 'Pass / Fail / Blocked / Skipped with evidence notes, URLs & screenshots', color: C.emerald },
      { n: '04', title: 'Defects & Redmine', desc: 'Pre-filled defect logs linked to failed steps & Redmine ticket URLs', color: C.rose },
      { n: '05', title: 'Senior Sign-Off', desc: 'Admin Review Mode, comments, Approve / Changes Requested', color: C.amber },
      { n: '06', title: 'Sync & Automate', desc: 'Export clean tabs back to Sheets + generate Playwright .spec.ts scripts', color: C.indigoDark },
    ];

    const colW = 3.72;
    const gapX = 0.43;
    steps.forEach((st, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = 0.65 + col * (colW + gapX);
      const y = 1.68 + row * 2.15;

      s.addShape('roundRect', {
        x,
        y,
        w: colW,
        h: 1.82,
        rectRadius: 0.09,
        fill: { color: C.white },
        line: { color: C.border, width: 1 },
      });
      s.addShape('roundRect', {
        x: x + 0.2,
        y: y + 0.2,
        w: 0.56,
        h: 0.36,
        rectRadius: 0.06,
        fill: { color: st.color },
      });
      s.addText(st.n, {
        x: x + 0.2,
        y: y + 0.2,
        w: 0.56,
        h: 0.36,
        align: 'center',
        valign: 'middle',
        fontFace: 'Calibri',
        fontSize: 12,
        bold: true,
        color: C.white,
      });
      s.addText(st.title, {
        x: x + 0.9,
        y: y + 0.2,
        w: colW - 1.1,
        h: 0.38,
        fontFace: 'Calibri',
        fontSize: 15,
        bold: true,
        color: C.ink,
      });
      s.addText(st.desc, {
        x: x + 0.22,
        y: y + 0.78,
        w: colW - 0.44,
        h: 0.85,
        fontFace: 'Calibri',
        fontSize: 12,
        color: C.zinc,
        lineSpacingMultiple: 1.25,
      });
    });

    s.addShape('roundRect', {
      x: 0.65,
      y: 6.08,
      w: 12.03,
      h: 0.72,
      rectRadius: 0.08,
      fill: { color: C.indigoSoft },
      line: { color: C.indigoBorder, width: 1 },
    });
    s.addText(
      'Core Principle:  Keep testers fast in Google Sheets & AI, while Cloud Firestore guarantees structured history, accurate metrics, and Senior QA governance.',
      {
        x: 0.9,
        y: 6.08,
        w: 11.53,
        h: 0.72,
        valign: 'middle',
        align: 'center',
        fontFace: 'Calibri',
        fontSize: 12.5,
        bold: true,
        color: C.indigoDark,
      }
    );
    s.addNotes(
      'QA AI Mentor connects all six stages into a single continuous loop. Crucially, teams don’t have to throw away their existing Google Sheets—our bidirectional sync brings them straight into structured cloud execution.'
    );
  }

  // SLIDE 4: System Architecture
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Technical Architecture', 'Full-Stack Design: Security, Speed & AI Resilience', 4, TOTAL);

    // 3 Architectural Pillars
    const tiers = [
      {
        title: '1. Frontend SPA (Browser)',
        badge: 'React 19 · TypeScript · Vite 8',
        color: C.indigo,
        items: [
          'Tailwind CSS v4 responsive UI (Desktop Sidebar + Mobile Drawer)',
          '3-pane Sheets QA Workbench + inline modals (no browser popups)',
          'Client-side Google OAuth (Sheets & Drive APIs)',
          'Exports: CSV, Excel (xlsx), PDF (jsPDF + AutoTable)',
        ],
      },
      {
        title: '2. Express Backend & WebSockets',
        badge: 'Node.js · server.ts · Port 3000',
        color: C.indigoDark,
        items: [
          'Keeps GEMINI_API_KEY & SMTP passwords strictly server-side',
          'Gemini primary: gemini-4-hydrogen (+ retry & flash-lite fallback)',
          'Multer file uploads (DOCX, PDF, XLSX, PPTX, audio, video)',
          'WebSocket bridge for Gemini Live Voice + TTS / Transcribe',
        ],
      },
      {
        title: '3. Cloud Persistence & Integrations',
        badge: 'Firebase · Google Workspace · SMTP',
        color: C.emerald,
        items: [
          'Firebase Auth (verified email) + Cloud Firestore RBAC rules',
          '10 validated collections/docs per user with default-deny',
          'Google Sheets v4 API & Drive v3 read/write sync',
          'Redmine tracker + Nodemailer pending-issue email alerts',
        ],
      },
    ];

    tiers.forEach((t, i) => {
      const x = 0.65 + i * 4.12;
      s.addShape('roundRect', {
        x,
        y: 1.58,
        w: 3.78,
        h: 4.55,
        rectRadius: 0.1,
        fill: { color: C.white },
        line: { color: C.border, width: 1 },
      });
      s.addShape('rect', { x, y: 1.58, w: 3.78, h: 0.85, fill: { color: t.color } });
      s.addText(t.title, {
        x: x + 0.22,
        y: 1.7,
        w: 3.34,
        h: 0.34,
        fontFace: 'Calibri',
        fontSize: 15,
        bold: true,
        color: C.white,
      });
      s.addText(t.badge, {
        x: x + 0.22,
        y: 2.04,
        w: 3.34,
        h: 0.28,
        fontFace: 'Calibri',
        fontSize: 10.5,
        color: 'E0E7FF',
      });
      s.addText(
        t.items.map((line) => ({
          text: `${line}\n`,
          options: { bullet: true, breakLine: false, paraSpaceAfter: 10 },
        })),
        {
          x: x + 0.2,
          y: 2.68,
          w: 3.38,
          h: 3.2,
          fontFace: 'Calibri',
          fontSize: 11.8,
          color: C.zinc,
          valign: 'top',
          lineSpacingMultiple: 1.24,
        }
      );
    });

    s.addText('Health Check: GET /api/health  →  200 OK   •   Model Fallback: 429 / 5xx auto-retry → gemini-3.5-flash-lite', {
      x: 0.65,
      y: 6.42,
      w: 12.03,
      h: 0.36,
      align: 'center',
      fontFace: 'Calibri',
      fontSize: 11,
      bold: true,
      color: C.muted,
    });
    s.addNotes(
      'Architecturally this is a clean 3-layer system. Secrets like the Gemini API key and SMTP password never reach the browser. Transient AI outages trigger exponential backoff and fall back smoothly from gemini-4-hydrogen to gemini-3.5-flash-lite.'
    );
  }

  // SLIDE 5: 11 Workspace Modules
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Navigation Map', '11 Integrated Modules Across 3 Sidebar Groups', 5, TOTAL);

    // Group 1: Workspace (7)
    addCard(
      s,
      0.65,
      1.55,
      6.15,
      5.1,
      'Workspace  (Daily QA Execution)',
      '•  Dashboard — Live suites pass rate, Redmine KPIs & shortcuts\n' +
        '•  Test Suites & Runs — Suites, Runner, Summary, Defects & Sheets Sync\n' +
        '•  Redmine Issues — Assigned ticket tracker + SMTP email alerts\n' +
        '•  Sheets QA — 3-pane live spreadsheet grid + AI Mentor panel\n' +
        '•  Media & E2E — Screenshot/video review → Playwright .spec.ts\n' +
        '•  Playwright Docs — In-app docs search, reader & AI summary\n' +
        '•  AI Agent — Context-aware QA chat with voice input & TTS',
      C.indigo
    );

    // Group 2: Standards & Learning (3)
    addCard(
      s,
      7.18,
      1.55,
      5.5,
      2.95,
      'Standards & Learning',
      '•  AI Lab — Chatbot, Deep Research, Live Voice call,\n' +
        '     Transcribe Audio & Analyze Docs (PDF/DOCX/XLSX/PPTX)\n' +
        '•  QA Hub — 8-tab team playbook + Senior Review notes\n' +
        '•  Manual Docs — 17 curated QA references, bookmarks,\n' +
        '     read tracking & personal study notes',
      C.emerald
    );

    // Group 3: Admin (1)
    addCard(
      s,
      7.18,
      4.78,
      5.5,
      1.87,
      'Administration  (Role-Gated)',
      '•  Users Table — Visible only to Senior QA Admin\n' +
        '•  Powers cross-team Member Switcher in QA Hub\n' +
        '     and Test Suites & Runs for review & sign-off',
      C.amber
    );
    s.addNotes(
      'Here’s the complete map of the sidebar. Daily execution lives in Workspace, learning and multi-modal AI live in Standards & Learning, and Senior QA oversight lives in Administration.'
    );
  }

  // SLIDE 6: Test Suites & Execution Runner
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Flagship Feature', 'Test Suites & Execution Runner', 6, TOTAL);

    const tabs = [
      { title: '1. Suites', desc: 'CRUD suites & atomic cases (up to 150/suite). Unique Test ID validation, priority/severity, CSV/Excel/Sheets import & export, Senior QA sign-off.', color: C.indigo },
      { title: '2. Execution Runner', desc: 'Step-by-step Pass / Fail / Blocked / Skipped / Not Run. Evidence notes, validated URLs, screenshot previews, Sync +N New & unsaved-change guards.', color: C.emerald },
      { title: '3. Release Summary', desc: 'Aggregates runs with Weighted Pass Rate (Pass ÷ Scored Executions). Shows “—” when unexecuted instead of misleading 0%. Drill straight into runs.', color: C.indigoDark },
      { title: '4. Defect Log', desc: 'Built-in bug log linked to failed run steps. Captures repro steps, expected vs. actual, evidence, Redmine ticket URL, status tracking & CSV export.', color: C.rose },
    ];

    tabs.forEach((t, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      addCard(
        s,
        0.65 + col * 6.23,
        1.6 + row * 2.1,
        5.8,
        1.82,
        t.title,
        t.desc,
        t.color
      );
    });

    // Bottom metric callout bar
    s.addShape('roundRect', {
      x: 0.65,
      y: 5.95,
      w: 12.03,
      h: 0.82,
      rectRadius: 0.08,
      fill: { color: C.emeraldBg },
      line: { color: 'A7F3D0', width: 1 },
    });
    s.addText(
      'Accuracy Safeguards:   Weighted Pass Rate   •   Duplicate Test ID Blocking   •   Sticky Unsaved-Changes Banner   •   Evidence URL Validation   •   150-Case Cap Reporting',
      {
        x: 0.9,
        y: 5.95,
        w: 11.53,
        h: 0.82,
        align: 'center',
        valign: 'middle',
        fontFace: 'Calibri',
        fontSize: 12,
        bold: true,
        color: '065F46',
      }
    );
    s.addNotes(
      'This is the heart of the recent major upgrade. Four tightly connected tabs give testers a full execution runner, weighted metrics that never lie on empty runs, unsaved-change protection, and one-click defect logging from failed steps.'
    );
  }

  // SLIDE 7: Bidirectional Google Sheets Sync
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Google Workspace Integration', 'Bidirectional Google Sheets Sync', 7, TOTAL);

    // Import column
    s.addShape('roundRect', {
      x: 0.65,
      y: 1.55,
      w: 5.65,
      h: 4.95,
      rectRadius: 0.1,
      fill: { color: C.white },
      line: { color: C.border, width: 1 },
    });
    s.addShape('rect', { x: 0.65, y: 1.55, w: 5.65, h: 0.65, fill: { color: C.indigo } });
    s.addText('←   Import From Google Sheets', {
      x: 0.9,
      y: 1.55,
      w: 5.15,
      h: 0.65,
      valign: 'middle',
      fontFace: 'Calibri',
      fontSize: 16,
      bold: true,
      color: C.white,
    });
    s.addText(
      [
        { text: '3 Sources: ', options: { bold: true } },
        { text: 'Open Sheet (auto-selected), Browse Google Drive, or Paste Sheet URL with live tab selector.\n', options: { paraSpaceAfter: 10 } },
        { text: 'Smart Header Scanner: ', options: { bold: true } },
        { text: 'Checks first 10 rows to skip title banners and find real columns.\n', options: { paraSpaceAfter: 10 } },
        { text: 'Negative Exclusions: ', options: { bold: true } },
        { text: 'Ignores “Bug ID / User ID” for Test ID and “Date / Updated” for Test Data.\n', options: { paraSpaceAfter: 10 } },
        { text: 'Hydrates Existing Work: ', options: { bold: true } },
        { text: 'Imports Status (Pass/Fail/Blocked/Skipped), Actual Result, Evidence & Redmine URLs.\n', options: { paraSpaceAfter: 10 } },
        { text: 'One-Click Automation: ', options: { bold: true } },
        { text: 'Auto-create an Execution Run AND log Failed rows straight into the Defect Log (linked!).', options: {} },
      ],
      {
        x: 0.92,
        y: 2.45,
        w: 5.12,
        h: 3.8,
        fontFace: 'Calibri',
        fontSize: 12.2,
        color: C.zinc,
        valign: 'top',
        lineSpacingMultiple: 1.25,
      }
    );

    // Center badge
    s.addShape('roundRect', {
      x: 6.45,
      y: 3.6,
      w: 0.43,
      h: 0.85,
      rectRadius: 0.08,
      fill: { color: C.indigoSoft },
      line: { color: C.indigoBorder, width: 1 },
    });
    s.addText('⇄', {
      x: 6.45,
      y: 3.6,
      w: 0.43,
      h: 0.85,
      align: 'center',
      valign: 'middle',
      fontFace: 'Calibri',
      fontSize: 20,
      bold: true,
      color: C.indigo,
    });

    // Export column
    s.addShape('roundRect', {
      x: 7.03,
      y: 1.55,
      w: 5.65,
      h: 4.95,
      rectRadius: 0.1,
      fill: { color: C.white },
      line: { color: C.border, width: 1 },
    });
    s.addShape('rect', { x: 7.03, y: 1.55, w: 5.65, h: 0.65, fill: { color: C.emerald } });
    s.addText('Export Back to Google Sheets   →', {
      x: 7.28,
      y: 1.55,
      w: 5.15,
      h: 0.65,
      valign: 'middle',
      fontFace: 'Calibri',
      fontSize: 16,
      bold: true,
      color: C.white,
    });
    s.addText(
      [
        { text: 'Push Suites or Runs: ', options: { bold: true } },
        { text: 'One-click “To Sheets” button on both the Suite toolbar and active Run header.\n', options: { paraSpaceAfter: 10 } },
        { text: 'Target Flexibility: ', options: { bold: true } },
        { text: 'Writes a new tab in your open spreadsheet—or creates a brand-new Google Sheet.\n', options: { paraSpaceAfter: 10 } },
        { text: 'Zero Stale Data: ', options: { bold: true } },
        { text: 'Ensures grid capacity and clears trailing old rows when overwriting smaller exports.\n', options: { paraSpaceAfter: 10 } },
        { text: 'Clean Formatting: ', options: { bold: true } },
        { text: 'Bold amber header row, frozen top row & auto-resized columns.\n', options: { paraSpaceAfter: 10 } },
        { text: 'Clickable Link: ', options: { bold: true } },
        { text: 'Confirmation banner includes a direct “Open in Google Sheets” anchor link.', options: {} },
      ],
      {
        x: 7.3,
        y: 2.45,
        w: 5.12,
        h: 3.8,
        fontFace: 'Calibri',
        fontSize: 12.2,
        color: C.zinc,
        valign: 'top',
        lineSpacingMultiple: 1.25,
      }
    );
    s.addNotes(
      'During the live demo, we will click Import Google Sheet and pull in an already-updated spreadsheet. Notice how it detects not just test cases, but existing Pass/Fail statuses, actual results, evidence notes, and Redmine links—and creates linked defects automatically.'
    );
  }

  // SLIDE 8: Defects, Redmine & Senior Sign-Off
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Governance & Traceability', 'From Failed Step to Redmine & Senior QA Sign-Off', 8, TOTAL);

    const nodes = [
      { label: 'Step Marked FAIL', sub: 'Runner captures Actual Result, Evidence Note & URL', color: C.rose },
      { label: 'Pre-Filled Defect', sub: 'Repro steps + expected/actual carried over automatically', color: 'B91C1C' },
      { label: 'Redmine Ticket Link', sub: 'External tracker URL + CSV export + status lifecycle', color: C.indigo },
      { label: 'Senior QA Review', sub: 'Admin inspects runs, comments & Approves suite', color: C.emerald },
    ];

    nodes.forEach((n, i) => {
      const x = 0.65 + i * 3.1;
      s.addShape('roundRect', {
        x,
        y: 1.85,
        w: 2.75,
        h: 1.75,
        rectRadius: 0.1,
        fill: { color: C.white },
        line: { color: C.border, width: 1 },
      });
      s.addShape('rect', { x, y: 1.85, w: 2.75, h: 0.14, fill: { color: n.color } });
      s.addText(n.label, {
        x: x + 0.18,
        y: 2.18,
        w: 2.39,
        h: 0.42,
        align: 'center',
        fontFace: 'Calibri',
        fontSize: 14.5,
        bold: true,
        color: C.ink,
      });
      s.addText(n.sub, {
        x: x + 0.18,
        y: 2.66,
        w: 2.39,
        h: 0.72,
        align: 'center',
        fontFace: 'Calibri',
        fontSize: 11,
        color: C.zinc,
        lineSpacingMultiple: 1.2,
      });
      if (i < 3) {
        s.addText('→', {
          x: x + 2.75,
          y: 2.42,
          w: 0.35,
          h: 0.45,
          align: 'center',
          valign: 'middle',
          fontFace: 'Calibri',
          fontSize: 18,
          bold: true,
          color: C.muted,
        });
      }
    });

    addCard(
      s,
      0.65,
      4.08,
      5.8,
      2.35,
      'Redmine Tracker + SMTP Email Alerts',
      'Track assigned testing issues with Issue Key, URL, Priority, Due Date, Notes, and 0–100% completion sliders. Configure one-click or scheduled pending-issue email digests via Nodemailer SMTP.',
      C.indigo
    );
    addCard(
      s,
      6.88,
      4.08,
      5.8,
      2.35,
      'Protected Senior QA Sign-Off Loop',
      'Admin Member Switcher opens any tester’s suites in read-only Review Mode with comment & sign-off controls (Pending / Approved / Changes Requested). Editing an approved suite flags/resets review status.',
      C.amber
    );
    s.addNotes(
      'This slide highlights full traceability. No more detached bug reports: a failed step pre-fills the defect form, links back to the exact run step, stores the Redmine URL, and feeds straight into Senior QA sign-off and release reporting.'
    );
  }

  // SLIDE 9: Sheets QA 3-Pane AI Workbench
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'AI-Assisted Test Design', 'Sheets QA 3-Pane Workbench & Mentor Panel', 9, TOTAL);

    const features = [
      { title: 'Review & Score', desc: 'Evaluates selected rows for Clarity, Readability & Senior Quality with severity flags and side-by-side rewrites.', color: C.indigo },
      { title: 'Story / Doc → Test Cases', desc: 'Turns user stories, acceptance criteria, or uploaded docs into structured atomic test cases with follow-up refinement.', color: C.emerald },
      { title: 'Missing Scenarios', desc: 'Finds gaps in positive/negative coverage, calculates coverage %, and stages rows into green (#C6EFCE) AI_Suggestions tab.', color: C.indigoDark },
      { title: 'Fill Test Data', desc: 'Generates valid, invalid, and boundary test data for selected rows and writes directly to the target cell.', color: C.amber },
      { title: 'Dev Handoff Translator', desc: 'Converts developer test cases into plain-English summaries, verification steps, glossary terms & watch-outs.', color: C.slate },
      { title: 'Actual Result Polish', desc: 'Rewrites raw notes into crisp defect-ready actual results with A1 preview before saving to Google Sheets.', color: C.rose },
    ];

    features.forEach((f, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      addCard(
        s,
        0.65 + col * 4.12,
        1.65 + row * 2.15,
        3.78,
        1.85,
        f.title,
        f.desc,
        f.color
      );
    });

    s.addShape('roundRect', {
      x: 0.65,
      y: 6.08,
      w: 12.03,
      h: 0.68,
      rectRadius: 0.08,
      fill: { color: C.indigoSoft },
      line: { color: C.indigoBorder, width: 1 },
    });
    s.addText('Zero Silent Overwrites:   Every Sheet write displays a Write Confirmation preview showing exact tab & A1 target cells first.', {
      x: 0.9,
      y: 6.08,
      w: 11.53,
      h: 0.68,
      align: 'center',
      valign: 'middle',
      fontFace: 'Calibri',
      fontSize: 12,
      bold: true,
      color: C.indigoDark,
    });
    s.addNotes(
      'In the Sheets QA 3-pane workbench, testers keep their live spreadsheet on the left and Senior AI Mentor capabilities on the right. Every write previews exact A1 ranges so AI never blindly overwrites live data.'
    );
  }

  // SLIDE 10: Automation, Voice & AI Lab
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Automation & Multimodal AI', 'Playwright E2E, AI Agent & 5-Tool AI Lab', 10, TOTAL);

    addCard(
      s,
      0.65,
      1.6,
      5.8,
      2.3,
      'Media & E2E  →  Playwright Scripts',
      'Upload screenshots or UI recordings to audit UI, functional, validation, accessibility & state issues. Generate atomic test cases plus ready-to-run Playwright .spec.ts files saved to disk & Firestore history.',
      C.indigo
    );
    addCard(
      s,
      6.88,
      1.6,
      5.8,
      2.3,
      'Playwright Docs & Voice AI Agent',
      'Search, read, and AI-summarize official Playwright documentation right inside the workspace. Ask the context-aware QA Agent questions using text or voice input (STT) with spoken Gemini TTS replies.',
      C.emerald
    );

    // AI Lab 5-tool band
    s.addShape('roundRect', {
      x: 0.65,
      y: 4.2,
      w: 12.03,
      h: 2.38,
      rectRadius: 0.1,
      fill: { color: C.white },
      line: { color: C.border, width: 1 },
    });
    s.addText('AI LAB — 5 Specialized Multimodal Tools (Cloud History Saved)', {
      x: 0.92,
      y: 4.42,
      w: 11.4,
      h: 0.36,
      fontFace: 'Calibri',
      fontSize: 13.5,
      bold: true,
      color: C.indigoDark,
    });
    const tools = [
      { t: 'Gemini Chatbot', d: 'Multi-turn selectable models\n(Hydrogen, Neon, Carbon, Lite)' },
      { t: 'Deep Research', d: 'Autonomous web agent\nwith follow-up Q&A' },
      { t: 'Live Voice', d: 'Real-time bidirectional\nWebSocket voice call' },
      { t: 'Transcribe Audio', d: 'Live microphone &\naudio file transcription' },
      { t: 'Analyze Docs', d: 'PDF, DOCX, XLSX, PPTX\nsummaries & Q&A' },
    ];
    tools.forEach((tl, idx) => {
      const tx = 0.92 + idx * 2.32;
      s.addShape('roundRect', {
        x: tx,
        y: 4.95,
        w: 2.15,
        h: 1.32,
        rectRadius: 0.08,
        fill: { color: C.indigoSoft },
        line: { color: C.indigoBorder, width: 1 },
      });
      s.addText(tl.t, {
        x: tx + 0.1,
        y: 5.1,
        w: 1.95,
        h: 0.34,
        align: 'center',
        fontFace: 'Calibri',
        fontSize: 12.5,
        bold: true,
        color: C.indigoDark,
      });
      s.addText(tl.d, {
        x: tx + 0.1,
        y: 5.48,
        w: 1.95,
        h: 0.65,
        align: 'center',
        fontFace: 'Calibri',
        fontSize: 10,
        color: C.zinc,
        lineSpacingMultiple: 1.2,
      });
    });
    s.addNotes(
      'Beyond manual QA, this workbench accelerates transition to Playwright automation from screenshots/videos and provides an entire AI Lab—including live voice calls, deep web research, audio transcription, and PDF/DOCX/XLSX/PPTX document analysis.'
    );
  }

  // SLIDE 11: QA Hub & Manual Docs
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Standards & Upskilling', 'QA Hub Playbook & Manual Docs Library', 11, TOTAL);

    addCard(
      s,
      0.65,
      1.6,
      5.8,
      4.9,
      'QA Hub — 8 Customizable Tabs',
      '1.  Matrix & RTM — 10-category coverage matrix & traceable RTM\n' +
        '2.  Checklists — Module-level QA checks with progress saving\n' +
        '3.  Examples — Side-by-side Good vs. Bad test case standards\n' +
        '4.  Bug & Design — Severity guide & test design techniques\n' +
        '5.  Playwright — Readiness checklist, a11y basics & snippets\n' +
        '6.  Sandbox — Interactive sample data for QA practice\n' +
        '7.  Pre-Review Gate — Self-check before Senior QA handoff\n' +
        '8.  Senior Review — Admin suggestions & team updates\n\n' +
        'Synced per user in Cloud Firestore; Senior QA Admin edits\nonly review notes & updates.',
      C.indigo
    );

    addCard(
      s,
      6.88,
      1.6,
      5.8,
      4.9,
      'Manual Docs Library — 17 Curated Guides',
      'Organized across Foundations, Test Management, Security & API,\nWeb & Accessibility, and Automation:\n\n' +
        '•  SmartBear TestComplete Documentation\n' +
        '•  ISTQB CTFL v4.0 Syllabus & Glossary\n' +
        '•  OWASP WSTG & API Security Top 10\n' +
        '•  TestRail Support & Azure Test Plans\n' +
        '•  Postman API Docs & Playwright Official Docs\n' +
        '•  W3C WAI (WCAG), MDN, BrowserStack & web.dev\n' +
        '•  Ministry of Testing & Google Testing Blog\n\n' +
        'Features: Search, filter, bookmarks, read tracking, personal\nstudy notes, custom doc CRUD & CSV export.',
      C.emerald
    );
    s.addNotes(
      'Great QA teams standardize how everyone writes and reviews tests. QA Hub stores your customizable team playbook in Firestore, while Manual Docs curates 17 industry-standard testing guides for continuous learning and onboarding.'
    );
  }

  // SLIDE 12: Security, RBAC & Reliability
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Enterprise Readiness', 'Security, Firestore RBAC & Reliability', 12, TOTAL);

    const rows: PptxGenJS.TableRow[] = [
      [
        { text: 'Collection', options: { bold: true, color: C.white, fill: { color: C.indigoDark } } },
        { text: 'Owner (QA Tester)', options: { bold: true, color: C.white, fill: { color: C.indigoDark } } },
        { text: 'Senior QA Admin', options: { bold: true, color: C.white, fill: { color: C.indigoDark } } },
        { text: 'Enforced Safeguard', options: { bold: true, color: C.white, fill: { color: C.indigoDark } } },
      ],
      ['testSuites', 'Full CRUD (reset to pending)', 'Read + Review Fields Only', 'Max 150 cases; no self-approval'],
      ['testRuns', 'Full CRUD', 'Read-Only', 'Integer summaries; passRate 0–100'],
      ['defects', 'Full CRUD', 'Read-Only', 'Enums + validated http(s) URLs'],
      ['qaHub/content', 'Full Update', 'Suggestions & Updates Only', 'Field allow-list via affectedKeys'],
      ['redmine / media / aiLab', 'Owner Full CRUD', 'Private (No Access)', 'Email-verified UID ownership'],
    ].map((r, rIdx) =>
      rIdx === 0
        ? (r as PptxGenJS.TableRow)
        : (r as string[]).map((txt, cIdx) => ({
            text: txt,
            options: {
              bold: cIdx === 0,
              color: cIdx === 0 ? C.ink : C.zinc,
              fill: { color: rIdx % 2 === 1 ? C.white : C.surface },
              fontSize: 11.5,
            },
          }))
    );

    s.addTable(rows, {
      x: 0.65,
      y: 1.58,
      w: 12.03,
      colW: [2.6, 3.0, 2.9, 3.53],
      rowH: 0.56,
      border: { type: 'solid', color: C.border, pt: 1 },
      fontFace: 'Calibri',
      valign: 'middle',
      margin: [0.06, 0.12, 0.06, 0.12],
    });

    addCard(
      s,
      0.65,
      5.22,
      3.78,
      1.35,
      'Zero Exposed Secrets',
      'GEMINI_API_KEY & SMTP passwords live strictly on the Express backend.',
      C.emerald
    );
    addCard(
      s,
      4.77,
      5.22,
      3.78,
      1.35,
      'Default-Deny Rules',
      'Verified Firebase Auth + immutable IDs/timestamps on every write.',
      C.indigo
    );
    addCard(
      s,
      8.89,
      5.22,
      3.78,
      1.35,
      'Resilient AI Pipeline',
      'Auto-retries + seamless fallback to gemini-3.5-flash-lite on high load.',
      C.amber
    );
    s.addNotes(
      'Security is enforced directly at the database layer—not just hidden in the UI. A tester cannot approve their own suite, and a Senior QA cannot accidentally delete a tester’s cases.'
    );
  }

  // SLIDE 13: 15-Minute Demo Agenda
  {
    const s = pptx.addSlide();
    s.background = { color: C.surface };
    addSlideHeader(s, 'Live Walkthrough', 'Monday Demo Agenda  (15 Minutes)', 13, TOTAL);

    const blocks = [
      { time: '0:00 – 1:30', title: 'Dashboard & Story', detail: 'Overview of KPIs, active Sheet & why we built this' },
      { time: '1:30 – 4:30', title: 'Import Google Sheet', detail: 'Smart header scan, preview Pass/Fail & hydrate run + defects' },
      { time: '4:30 – 6:30', title: 'Execute & Export', detail: 'Runner pass rate, evidence, Redmine link & To Sheets push' },
      { time: '6:30 – 8:00', title: 'Senior QA Sign-Off', detail: 'Admin Review Mode, comment thread & RBAC rules' },
      { time: '8:00 – 10:00', title: 'Sheets QA + AI Mentor', detail: 'Review scores, Story → Cases & Write Confirm preview' },
      { time: '10:00 – 15:00', title: 'Automation, Lab & Q&A', detail: 'Media → Playwright spec, QA Hub, Docs & open questions' },
    ];

    blocks.forEach((b, i) => {
      const y = 1.58 + i * 0.86;
      s.addShape('roundRect', {
        x: 0.65,
        y,
        w: 2.05,
        h: 0.64,
        rectRadius: 0.07,
        fill: { color: i % 2 === 0 ? C.indigo : C.indigoDark },
      });
      s.addText(b.time, {
        x: 0.65,
        y,
        w: 2.05,
        h: 0.64,
        align: 'center',
        valign: 'middle',
        fontFace: 'Calibri',
        fontSize: 12.5,
        bold: true,
        color: C.white,
      });
      s.addShape('roundRect', {
        x: 2.88,
        y,
        w: 9.8,
        h: 0.64,
        rectRadius: 0.07,
        fill: { color: C.white },
        line: { color: C.border, width: 1 },
      });
      s.addText(b.title, {
        x: 3.16,
        y,
        w: 3.05,
        h: 0.64,
        valign: 'middle',
        fontFace: 'Calibri',
        fontSize: 14,
        bold: true,
        color: C.ink,
      });
      s.addText(b.detail, {
        x: 6.25,
        y,
        w: 6.2,
        h: 0.64,
        valign: 'middle',
        fontFace: 'Calibri',
        fontSize: 12,
        color: C.zinc,
      });
    });
    s.addNotes(
      'Here’s our 15-minute run of show. Let’s dive straight into the live app starting with the Dashboard!'
    );
  }

  // SLIDE 14: Next Steps & Q&A
  {
    const s = pptx.addSlide();
    s.background = { color: C.indigoDark };
    s.addShape('rect', { x: 0, y: 0, w: 0.28, h: 7.5, fill: { color: C.emerald } });

    s.addText('THANK YOU  •  OPEN FOR QUESTIONS', {
      x: 0.95,
      y: 1.55,
      w: 8,
      h: 0.36,
      fontFace: 'Calibri',
      fontSize: 11.5,
      bold: true,
      color: '6EE7B7',
      charSpacing: 1.5,
    });
    s.addText('Ready for Live QA Team Rollout', {
      x: 0.95,
      y: 2.02,
      w: 11,
      h: 0.95,
      fontFace: 'Calibri',
      fontSize: 44,
      bold: true,
      color: C.white,
    });

    const recap = [
      '✓   Production build & TypeScript checks green (0 errors)',
      '✓   Cloud Firestore rules deployed & verified',
      '✓   Bidirectional Google Sheets sync ready with sample CSV',
      '✓   Push latest code to GitHub to update Render deployment',
    ];
    s.addText(
      recap.map((line) => ({ text: `${line}\n`, options: { paraSpaceAfter: 14 } })),
      {
        x: 0.95,
        y: 3.2,
        w: 10.2,
        h: 2.2,
        fontFace: 'Calibri',
        fontSize: 18,
        color: 'E0E7FF',
      }
    );

    s.addShape('roundRect', {
      x: 0.95,
      y: 5.55,
      w: 11.4,
      h: 1.05,
      rectRadius: 0.08,
      fill: { color: '2E2A72' },
      line: { color: '4F46E5', width: 1 },
    });
    s.addText(`Shared App URL:   ${APP_SHARED_URL}`, {
      x: 1.25,
      y: 5.72,
      w: 10.8,
      h: 0.34,
      fontFace: 'Calibri',
      fontSize: 12.5,
      bold: true,
      color: C.white,
    });
    s.addText(`Senior QA Admin:  ${ADMIN_EMAIL}   •   Database:  ${FIRESTORE_DB_ID}`, {
      x: 1.25,
      y: 6.1,
      w: 10.8,
      h: 0.3,
      fontFace: 'Calibri',
      fontSize: 10.5,
      color: 'C7D2FE',
    });
    s.addNotes(
      'Thank you! Key takeaway: QA AI Mentor brings Google Sheets convenience together with cloud governance, accurate execution metrics, AI review, and Playwright automation. Happy to answer any questions!'
    );
  }

  await pptx.writeFile({ fileName: PPTX_PATH });
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await buildDocx();
  await buildPptx();
  const [docxStat, pptxStat] = await Promise.all([fs.stat(DOCX_PATH), fs.stat(PPTX_PATH)]);
  console.log(`Generated ${DOCX_PATH} (${docxStat.size} bytes)`);
  console.log(`Generated ${PPTX_PATH} (${pptxStat.size} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
