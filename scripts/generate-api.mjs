import { readFile, writeFile } from 'node:fs/promises';
// Generate transport DTOs from the currently used goctl .api type grammar.
const input = await readFile('contracts/design.api', 'utf8');
const typeBlock = input.slice(input.indexOf('type ('), input.indexOf('@server'));
const types = [...typeBlock.matchAll(/(\w+)\s*\{([^{}]*(?:interface\{\}[^{}]*)*)\}/g)];
function map(type) {
  if (type.startsWith('[]')) return 'Array<' + map(type.slice(2)) + '>';
  if (type.startsWith('map[string]')) return 'Record<string, ' + map(type.slice(11)) + '>';
  if (type === 'interface{}') return 'unknown';
  if (type === 'string' || type === 'bool') return type === 'bool' ? 'boolean' : 'string';
  if (/^(int|int64|float64)$/.test(type)) return 'number';
  if (/^[A-Z]\w*$/.test(type)) return type;
  throw new Error('Unsupported API type: ' + type);
}
const output = ['// Generated from contracts/design.api by pnpm generate:api. Do not edit.'];
for (const [, name, fields] of types) {
  const members = [...fields.matchAll(/(\w+)\s+(\S+)\s+`([^`]+)`/g)].map(([, , type, tag]) => {
    const spec = tag.match(/(?:json|path|form|header):"([^"]+)"/);
    if (!spec) throw new Error('Missing transport tag: ' + tag);
    const [key, ...options] = spec[1].split(',');
    return '  ' + JSON.stringify(key) + (options.includes('optional') ? '?' : '') + ': ' + map(type) + ';';
  });
  if (!members.length) throw new Error('Empty API type: ' + name);
  output.push('export interface ' + name + ' {\n' + members.join('\n') + '\n}');
}
if (types.length < 20) throw new Error('Unexpected API grammar; refusing partial generation');
await writeFile('packages/api-client/src/generated.ts', output.join('\n\n') + '\n');
console.log('Generated ' + types.length + ' API DTOs');
