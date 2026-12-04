// Helpers shared by the curriculum step components.

export const STEP_LABELS = {
  setup: 'Get it running', tour: 'App tour', lesson: 'Lesson', build: 'Build', break: 'Break & fix',
  review: 'Code review', wrapup: 'Wrap-up',
  // older demo content
  coding: 'Coding', resources: 'Resources', fault_injection: 'Fault injection', familiarization: 'Explore',
};

const PRISM = {
  python: 'python', py: 'python', javascript: 'javascript', js: 'javascript', jsx: 'jsx',
  typescript: 'typescript', ts: 'typescript', tsx: 'tsx', go: 'go', rust: 'rust', rs: 'rust',
  json: 'json', yaml: 'yaml', yml: 'yaml', css: 'css', scss: 'css', html: 'markup', xml: 'markup',
  markup: 'markup', jinja: 'markup', sql: 'sql', bash: 'bash', sh: 'bash', shell: 'bash',
  powershell: 'bash', c: 'c', cpp: 'cpp', 'c++': 'cpp', markdown: 'markdown', md: 'markdown',
};

/** Prism language name for a language or file extension (C-like fallback). */
export function prismLanguage(language) {
  return PRISM[(language || '').toLowerCase()] || 'clike';
}

export function langFromFile(file) {
  return (file || '').split('.').pop()?.toLowerCase();
}

/** Blocks of a step; older payloads with only a description become one text block. */
export function stepBlocks(payload = {}) {
  if (Array.isArray(payload.blocks) && payload.blocks.length) return payload.blocks;
  const text = payload.description || payload.summary;
  return text ? [{ type: 'text', id: 'b0', md: text }] : [];
}

/** Section title for the "On this page" list, if a block starts a new section. */
export function blockHeading(block) {
  if (block.type === 'text') {
    const m = /^#{1,3}\s+(.+)$/m.exec(block.md || '');
    return m ? m[1].replace(/[*_`]/g, '') : null;
  }
  return {
    commands: 'Commands', checklist: 'Checklist', quiz: 'Quick check', hints: 'Hints', mapping: 'App → code',
    flow: 'How it flows', terms: 'Key terms', diff: 'Suggested change', links: 'Read more', criteria: 'Done when',
  }[block.type] || null;
}

// Monaco language id for a file path (the in-browser editor)
const MONACO_LANGUAGES = {
  py: 'python', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript', html: 'html', htm: 'html', css: 'css', scss: 'scss',
  json: 'json', md: 'markdown', go: 'go', java: 'java', rb: 'ruby', php: 'php', rs: 'rust',
  yml: 'yaml', yaml: 'yaml', sh: 'shell', sql: 'sql', c: 'c', h: 'c', cpp: 'cpp', cs: 'csharp',
  kt: 'kotlin', swift: 'swift', xml: 'xml', toml: 'ini', ini: 'ini', cfg: 'ini',
};

export function monacoLanguage(path = '') {
  const ext = path.split('.').pop().toLowerCase();
  return MONACO_LANGUAGES[ext] || 'plaintext';
}
