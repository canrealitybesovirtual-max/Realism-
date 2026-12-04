import validator from 'gltf-validator'; import { readFileSync } from 'node:fs';
for (const f of process.argv.slice(2)) { const r = await validator.validateBytes(new Uint8Array(readFileSync(f)), { maxIssues: 20 });
  console.log(f.split('/').pop(), 'errors', r.issues.numErrors, 'warnings', r.issues.numWarnings, r.issues.messages.filter(m => m.severity < 2).slice(0, 5).map(m => m.code + ' ' + m.message + ' ' + m.pointer).join(' | ')); }
