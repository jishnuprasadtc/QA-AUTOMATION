export type ManualDocCategory =
  | 'Foundations'
  | 'Test Management'
  | 'Web & Accessibility'
  | 'Security & API'
  | 'Automation';

export type ManualDocLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export interface ManualDocResource {
  id: string;
  title: string;
  provider: string;
  url: string;
  category: ManualDocCategory;
  level: ManualDocLevel;
  description: string;
  skillsCovered: string[];
  recommended?: boolean;
  isCustom?: boolean;
}

export const MANUAL_DOC_CATEGORIES: ManualDocCategory[] = [
  'Foundations',
  'Test Management',
  'Web & Accessibility',
  'Security & API',
  'Automation',
];

export const DEFAULT_MANUAL_DOCS: ManualDocResource[] = [
  {
    id: 'doc-smartbear-tc',
    title: 'SmartBear TestComplete Documentation',
    provider: 'SmartBear',
    url: 'https://support.smartbear.com/testcomplete/docs/index.html',
    category: 'Test Management',
    level: 'Intermediate',
    description:
      'Official SmartBear TestComplete reference covering functional test planning, manual & UI test design, object checkpoints, debugging, and test reporting workflows.',
    skillsCovered: ['Test Planning', 'Checkpoints', 'UI Testing', 'Reporting'],
    recommended: true,
  },
  {
    id: 'doc-istqb-ctfl',
    title: 'ISTQB CTFL v4.0 Syllabus & Glossary',
    provider: 'ISTQB',
    url: 'https://istqb.org/certifications/certified-tester-foundation-level-ctfl-v4-0/',
    category: 'Foundations',
    level: 'Beginner',
    description:
      'The global foundation standard for manual QA: EP, Boundary Value Analysis, Decision Tables, State Transition testing, SDLC/STLC, and standard QA terminology.',
    skillsCovered: ['EP & BVA', 'Decision Tables', 'Defect Lifecycle', 'QA Glossary'],
    recommended: true,
  },
  {
    id: 'doc-owasp-wstg',
    title: 'OWASP Web Security Testing Guide (WSTG)',
    provider: 'OWASP',
    url: 'https://wstg.owasp.org/',
    category: 'Security & API',
    level: 'Intermediate',
    description:
      'Industry-standard open manual for web security and edge-case testing — authentication, authorization, session handling, input validation, and business logic flaws.',
    skillsCovered: ['Auth & RBAC', 'Input Validation', 'Session Checks', 'Security Cases'],
    recommended: true,
  },
  {
    id: 'doc-testrail-support',
    title: 'TestRail Support & User Guide',
    provider: 'TestRail',
    url: 'https://support.testrail.com/',
    category: 'Test Management',
    level: 'Beginner',
    description:
      'Practical guides for authoring structured manual test cases, organizing suites and test runs, linking requirements (RTM), and tracking release readiness metrics.',
    skillsCovered: ['Test Case Structure', 'Test Runs', 'RTM Traceability', 'Metrics'],
  },
  {
    id: 'doc-mdn-testing',
    title: 'MDN Web Tools & Cross-Browser Testing',
    provider: 'Mozilla (MDN)',
    url: 'https://developer.mozilla.org/en-US/docs/Learn/Tools_and_testing',
    category: 'Web & Accessibility',
    level: 'Beginner',
    description:
      'Clear official web documentation on functional verification, cross-browser compatibility, responsive layouts, and browser DevTools debugging basics.',
    skillsCovered: ['Cross-Browser QA', 'DevTools', 'HTML/CSS Checks', 'Responsive UI'],
  },
  {
    id: 'doc-w3c-wai',
    title: 'W3C WAI Test & Evaluate (WCAG)',
    provider: 'W3C',
    url: 'https://www.w3.org/WAI/test-evaluate/',
    category: 'Web & Accessibility',
    level: 'Intermediate',
    description:
      'Official accessibility evaluation guides covering WCAG checks, keyboard navigation, contrast, form labels, and assistive technology verification.',
    skillsCovered: ['WCAG 2.2', 'Keyboard Nav', 'ARIA & Labels', 'Screen Readers'],
  },
  {
    id: 'doc-azure-testplans',
    title: 'Microsoft Azure Test Plans Documentation',
    provider: 'Microsoft Learn',
    url: 'https://learn.microsoft.com/en-us/azure/devops/test/index?view=azure-devops',
    category: 'Test Management',
    level: 'Intermediate',
    description:
      'Enterprise documentation for planned manual testing, exploratory testing sessions, user acceptance testing (UAT), and diagnostic bug capture.',
    skillsCovered: ['Exploratory Testing', 'UAT', 'Test Suites', 'Bug Linking'],
  },
  {
    id: 'doc-mot-dojo',
    title: 'Ministry of Testing Dojo & Guides',
    provider: 'Ministry of Testing',
    url: 'https://www.ministryoftesting.com/dojo',
    category: 'Foundations',
    level: 'Beginner',
    description:
      'Community-driven QA learning hub with practical courses, glossaries, and articles on exploratory testing, accessibility, risk analysis, and testing mindset.',
    skillsCovered: ['Exploratory QA', 'Risk-Based Testing', 'Critical Thinking', 'Heuristics'],
  },
  {
    id: 'doc-browserstack-guide',
    title: 'BrowserStack Testing Guides',
    provider: 'BrowserStack',
    url: 'https://www.browserstack.com/guide',
    category: 'Web & Accessibility',
    level: 'Beginner',
    description:
      'Practical playbooks for manual testing across real desktop/mobile browsers, visual regression spotting, responsive breakpoints, and bug reporting.',
    skillsCovered: ['Real Devices', 'Mobile Breakpoints', 'Visual QA', 'Playbooks'],
  },
  {
    id: 'doc-postman-docs',
    title: 'Postman API Testing Learning Docs',
    provider: 'Postman',
    url: 'https://learning.postman.com/docs/getting-started/overview/',
    category: 'Security & API',
    level: 'Intermediate',
    description:
      'Official guide to testing REST APIs manually — inspecting status codes (400/401/403/404/500), headers, schemas, negative payloads, and collections.',
    skillsCovered: ['REST APIs', 'HTTP Status Codes', 'Negative Payloads', 'Collections'],
  },
  {
    id: 'doc-smartbear-learn',
    title: 'SmartBear Software Testing Resource Hub',
    provider: 'SmartBear',
    url: 'https://smartbear.com/learn/',
    category: 'Foundations',
    level: 'Beginner',
    description:
      'Articles and learning guides from SmartBear covering agile QA strategy, test management fundamentals, API quality, and team collaboration.',
    skillsCovered: ['Agile QA', 'Test Strategy', 'Quality Metrics', 'Best Practices'],
  },
  {
    id: 'doc-playwright-intro',
    title: 'Playwright Official Documentation',
    provider: 'Microsoft / Playwright',
    url: 'https://playwright.dev/docs/intro',
    category: 'Automation',
    level: 'Advanced',
    description:
      'Reference docs for transitioning manual test cases into reliable automation with role-based locators, auto-waiting assertions, network mocking, and traces.',
    skillsCovered: ['Role Locators', 'Web-First Expects', 'Network Mocking', 'Trace Viewer'],
    recommended: true,
  },
  {
    id: 'doc-webdev-cwv',
    title: 'Google web.dev Core Web Vitals Guide',
    provider: 'Google / web.dev',
    url: 'https://web.dev/learn-core-web-vitals/',
    category: 'Web & Accessibility',
    level: 'Intermediate',
    description:
      'Official Google guide to measuring and verifying Largest Contentful Paint (LCP), Interaction to Next Paint (INP), and Cumulative Layout Shift (CLS) thresholds.',
    skillsCovered: ['LCP <= 2.5s', 'INP <= 200ms', 'CLS <= 0.1', 'Page Speed'],
    recommended: true,
  },
  {
    id: 'doc-owasp-api-top10',
    title: 'OWASP API Security Top 10',
    provider: 'OWASP',
    url: 'https://api-security.owasp.org/',
    category: 'Security & API',
    level: 'Advanced',
    description:
      'Authoritative API risk taxonomy covering BOLA, broken authentication, mass assignment, unrestricted resource consumption, and improper inventory management.',
    skillsCovered: ['BOLA / BFLA', 'API Auth', 'Mass Assignment', 'Rate Limits'],
    recommended: true,
  },
  {
    id: 'doc-google-testing-blog',
    title: 'Google Testing Blog',
    provider: 'Google',
    url: 'https://testing.googleblog.com/',
    category: 'Foundations',
    level: 'Intermediate',
    description:
      'Engineering articles from Google on test coverage philosophy, avoiding flaky tests, test sizes (small/medium/large), code review quality, and testing culture.',
    skillsCovered: ['Test Pyramid', 'Flake Prevention', 'Coverage Culture', 'Code Quality'],
  },
  {
    id: 'doc-iso-25010',
    title: 'ISO/IEC 25010 Software Quality Model',
    provider: 'ISO 25000 Portal',
    url: 'https://iso25000.com/index.php/en/iso-25000-standards/iso-25010',
    category: 'Foundations',
    level: 'Intermediate',
    description:
      'Reference overview of software quality characteristics used in ISTQB v4.0: functional suitability, performance efficiency, compatibility, interaction capability, reliability, security, maintainability, and flexibility.',
    skillsCovered: ['Non-Functional QA', 'Risk Mapping', 'Reliability', 'Compatibility'],
  },
  {
    id: 'doc-grafana-k6',
    title: 'Grafana k6 Load & Performance Docs',
    provider: 'Grafana Labs',
    url: 'https://grafana.com/docs/k6/latest/',
    category: 'Automation',
    level: 'Advanced',
    description:
      'Official documentation for scriptable HTTP/API load, stress, soak, and spike testing with latency percentile thresholds and CI checks.',
    skillsCovered: ['Load Testing', 'Spike & Soak', 'Thresholds', 'API Latency'],
  },
];

export function isValidSafeDocUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
