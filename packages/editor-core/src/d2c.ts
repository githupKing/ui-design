import {resolveNode,type DesignDocument,type DesignNode} from '@design/document';
import lockfileTemplate from '../../../templates/d2c-react/package-lock.json';

export interface D2CReport { pages: number; nodes: number; assets: number; warnings: string[] }
export interface D2CResult { files: Record<string, string | Uint8Array>; report: D2CReport }
export interface D2COptions { name?: string; title?: string; images?: (assetId: string) => string | undefined }

const px = (value: number) => `${Math.round(value * 100) / 100}px`;
const escapeText = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escapeAttr = (value: string) => escapeText(value).replace(/\n/g, ' ');
const componentName = (index: number) => `Page${index + 1}`;
const routeKey = (index: number) => `page-${index + 1}`;

function safeName(value: string) {
  const name = value.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return name ? (/^[a-z]/.test(name) ? name : 'app-' + name) : 'design-app';
}

export function generateReactProject(doc: DesignDocument, frameIds: string[], options: D2COptions = {}): D2CResult {
  const unique = [...new Set(frameIds)].slice(0, 10);
  if (!unique.length) throw new Error('请至少选择一个画板作为页面');
  if (unique.length > 10) throw new Error('一次最多生成 10 个页面');
  for (const id of unique) {
    const node = doc.nodes[id];
    if (!node || node.type !== 'frame') throw new Error('只能选择画板作为页面：' + id);
  }
  const colors = new Map<string, string>(), fonts = new Map<string, string>(), warnings = new Set<string>();
  const warn = (value: string) => { if (warnings.size < 80) warnings.add(value); };
  warn('响应式约束、原型交互与真实接口未生成，需在工程中补齐');
  warn('字体文件未随工程打包，运行环境需提供或替换字体');
  const colorVar = (value: string) => {
    if (!/^#[0-9a-f]{8}$/i.test(value)) return value;
    if (value.slice(7).toLowerCase() === '00') return 'transparent';
    if (!colors.has(value)) colors.set(value, '--color-' + (colors.size + 1));
    return `var(${colors.get(value)})`;
  };
  const fontVar = (value: string) => {
    if (!fonts.has(value)) fonts.set(value, '--font-' + (fonts.size + 1));
    return `var(${fonts.get(value)})`;
  };
  const assets = new Map<string, { path: string; bytes: Uint8Array }>();
  const assetPath = (id: string) => {
    if (assets.has(id)) return assets.get(id)!.path;
    const data = options.images?.(id);
    const match = data ? /^data:([^;,]+);base64,(.+)$/.exec(data) : null;
    if (!match) { warn('缺少图片资源，已用占位块：' + id); return undefined; }
    const ext = ({'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg'} as Record<string, string>)[match[1]] || 'bin';
    const binary = atob(match[2]), bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    const path = `public/assets/${id.replace(/[^A-Za-z0-9_-]/g, '_')}.${ext}`;
    assets.set(id, {path, bytes});
    return '/' + path.replace(/^public\//, '');
  };
  let nodeCount = 0;
  const usesFlow = (node: DesignNode) => !!node.layout && node.layout.mode !== 'none';
  const render = (id: string, inFlow: boolean, root = false): string => {
    const node = resolveNode(doc, id) || doc.nodes[id];
    if (!node || !node.visible) return '';
    nodeCount++;
    const key = 's' + nodeCount;
    const style: Record<string, string | number> = {};
    if (root) {
      style.position = 'relative';
      style.width = px(node.width);
      style.height = px(node.height);
      style.flexShrink = 0;
    } else if (inFlow && node.layoutItem?.position !== 'absolute') {
      style.width = node.width > 0 ? px(node.width) : 'auto';
      style.height = node.height > 0 ? px(node.height) : 'auto';
      style.flex = node.layoutItem?.widthMode === 'fill' ? '1 1 0' : '0 0 auto';
      if (node.layoutItem?.heightMode === 'fill') style.alignSelf = 'stretch';
      if (node.type === 'frame' || node.type === 'group' || node.component || node.instance) style.position = 'relative';
    } else {
      style.position = 'absolute';
      style.left = px(node.x);
      style.top = px(node.y);
      style.width = px(node.width);
      style.height = px(node.height);
    }
    if (node.opacity < 1) style.opacity = Math.max(0, Math.round(node.opacity * 100) / 100);
    const transform: string[] = [];
    if (node.rotation) transform.push(`rotate(${Math.round(node.rotation * 100) / 100}deg)`);
    if (node.flipX) transform.push('scaleX(-1)');
    if (node.flipY) transform.push('scaleY(-1)');
    if (transform.length) style.transform = transform.join(' ');
    const paint = node.paint;
    if (node.type !== 'text' && node.type !== 'image' && paint.fill && paint.fill.slice(7).toLowerCase() !== '00') style.background = colorVar(paint.fill);
    if (paint.strokeWidth > 0 && paint.stroke && paint.stroke.slice(7).toLowerCase() !== '00') {
      style.border = `${px(paint.strokeWidth)} solid ${colorVar(paint.stroke)}`;
    }
    if (node.type === 'ellipse') style.borderRadius = '50%';
    else if (paint.radius > 0) style.borderRadius = px(paint.radius);
    if (node.clipContent) style.overflow = 'hidden';
    if (node.paint.fills && (node.paint.fills.length > 1 || node.paint.fills.some(fill => fill.type !== 'solid'))) warn('渐变/多填充仅生成主色：' + node.name);
    if (node.paint.strokes && node.paint.strokes.length > 1) warn('多描边仅生成主描边：' + node.name);
    if (node.paint.effects?.length) warn('阴影/模糊效果未生成：' + node.name);
    if (node.text?.runs && node.text.runs.length > 1) warn('多段文字样式未拆分：' + node.name);
    if (node.imageCrop) warn('图片裁剪未生成：' + node.name);
    if (node.mask) warn('蒙版未生成：' + node.name);
    if (node.component || node.instance) warn('组件/实例按静态容器导出：' + node.name);
    if (node.type === 'path') warn('自定义矢量路径按容器导出：' + node.name);
    const flow = usesFlow(node);
    if (flow) {
      style.display = 'flex';
      style.flexDirection = node.layout!.mode === 'horizontal' ? 'row' : 'column';
      if (node.layout!.gap) style.gap = px(node.layout!.gap);
      const p = node.layout!.padding || [0, 0, 0, 0];
      if (p.some(Boolean)) style.padding = p.map(px).join(' ');
      const align = ({start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch'} as Record<string, string>)[node.layout!.align];
      if (align) style.alignItems = align;
      if (node.layout!.wrap) style.flexWrap = 'wrap';
      const justify = node.layout!.justify;
      if (justify) style.justifyContent = ({start: 'flex-start', center: 'center', end: 'flex-end', 'space-between': 'space-between'} as Record<string, string>)[justify];
    }
    const children = node.children.map(child => render(child, flow)).join('');
    const styleExpr = `styles[${JSON.stringify(key)}]`;
    styles.push([key, style]);
    const tag = root ? 'main' : node.type === 'text' ? 'p' : node.type === 'image' ? 'img' : 'div';
    if (node.type === 'text') {
      const text = node.text;
      if (!text) return '';
      style.margin = 0;
      style.fontFamily = fontVar(text.fontFamily);
      style.fontSize = px(text.fontSize);
      style.fontWeight = text.fontWeight;
      style.lineHeight = px(text.lineHeight);
      if (text.letterSpacing) style.letterSpacing = px(text.letterSpacing);
      style.textAlign = text.align;
      style.color = colorVar(text.color);
      style.whiteSpace = 'pre-wrap';
      return `<${tag} style={${styleExpr}}>${escapeText(text.content)}</${tag}>`;
    }
    if (node.type === 'image') {
      const src = node.assetId ? assetPath(node.assetId) : undefined;
      if (!src) return `<div style={${styleExpr}} />`;
      style.objectFit = node.imageFit || 'cover';
      return `<img src=${JSON.stringify(src)} alt=${JSON.stringify(escapeAttr(node.name))} style={${styleExpr}} />`;
    }
    return `<${tag} style={${styleExpr}}>${children}</${tag}>`;
  };
  const styles: [string, Record<string, string | number>][] = [];
  const pages = unique.map((frameId, index) => ({frameId, frame: doc.nodes[frameId], index, name: componentName(index)}));
  // Build pages one by one so each TSX owns only its style map.
  let totalNodes = 0;
  const pageFiles: Record<string, string> = {};
  const pageExports: string[] = [];
  for (const page of pages) {
    styles.length = 0;
    nodeCount = 0;
    const body = render(page.frameId, false, true);
    const styleSource = styles.map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(',\n');
    totalNodes += nodeCount;
    pageFiles[`src/pages/${page.name}.tsx`] = `import type {CSSProperties} from 'react';\n\nconst styles: Record<string, CSSProperties> = {\n${styleSource}\n};\n\nexport function ${page.name}() {\n  return (\n    ${body}\n  );\n}\n`;
    pageExports.push(`import {${page.name}} from './pages/${page.name}';`);
  }
  const nav = pages.map(page => `  {key: '${routeKey(page.index)}', label: ${JSON.stringify(page.frame.name)}, Page: ${page.name}}`).join(',\n');
  const app = `import {useEffect,useState} from 'react';\n${pageExports.join('\n')}\n\nconst pages = [\n${nav}\n];\n\nexport default function App() {\n  const [hash, setHash] = useState(location.hash);\n  useEffect(() => { const change = () => setHash(location.hash); window.addEventListener('hashchange', change); return () => window.removeEventListener('hashchange', change); }, []);\n  const active = pages.find(page => hash === '#/' + page.key) || pages[0];\n  const Active = active.Page;\n  return (\n    <div className="app-shell">\n      <header className="app-header"><strong>${escapeText(options.title || '设计稿')}</strong><nav>{pages.map(page => <a key={page.key} href={'#/' + page.key} className={active.key === page.key ? 'active' : ''}>{page.label}</a>)}</nav></header>\n      <div className="stage"><Active /></div>\n    </div>\n  );\n}\n`;
  const main = `import {createRoot} from 'react-dom/client';\nimport App from './App';\nimport './index.css';\nimport './theme.css';\nimport './app.css';\n\ncreateRoot(document.getElementById('root')!).render(<App />);\n`;
  const pkgName = safeName(options.name || 'design-app');
  const theme = `:root {\n${[...colors].map(([value, name]) => `  ${name}: ${value};`).join('\n')}\n${[...fonts].map(([value, name]) => `  ${name}: ${JSON.stringify(value)}, sans-serif;`).join('\n')}\n}\n`;
  const files: Record<string, string | Uint8Array> = {
    'package-lock.json': JSON.stringify(lockfileTemplate, null, 2).replace(/"name": "d2c-smoke"/g, '"name": ' + JSON.stringify(pkgName)) + '\n',
    'package.json': JSON.stringify({
      name: pkgName,
      private: true,
      version: '0.1.0',
      type: 'module',
      scripts: {dev: 'vite', build: 'tsc -b && vite build', preview: 'vite preview'},
      dependencies: {react: '^18.3.1', 'react-dom': '^18.3.1'},
      devDependencies: {'@types/react': '^18.3.12', '@types/react-dom': '^18.3.1', '@vitejs/plugin-react': '^4.3.4', typescript: '^5.7.2', vite: '^6.0.3'},
    }, null, 2) + '\n',
    'vite.config.ts': "import {defineConfig} from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({plugins: [react()]});\n",
    'tsconfig.json': JSON.stringify({compilerOptions: {target: 'ES2020', useDefineForClassFields: true, lib: ['ES2020', 'DOM', 'DOM.Iterable'], module: 'ESNext', skipLibCheck: true, moduleResolution: 'Bundler', allowImportingTsExtensions: true, resolveJsonModule: true, isolatedModules: true, noEmit: true, jsx: 'react-jsx', strict: true}, include: ['src']}, null, 2) + '\n',
    'index.html': `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>${escapeText(options.title || '设计稿')}</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n`,
    'src/main.tsx': main,
    'src/App.tsx': app,
    'src/theme.css': theme,
    'src/index.css': '* { box-sizing: border-box; }\nhtml, body, #root { margin: 0; min-height: 100%; }\nbody { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #f3f3f1; color: #222; }\np { margin: 0; }\n',
    'src/vite-env.d.ts': "declare module '*.css';\n",
    'src/app.css': '.app-shell { min-height: 100vh; display: flex; flex-direction: column; }\n.app-header { display: flex; align-items: center; gap: 20px; padding: 12px 24px; background: #fff; border-bottom: 1px solid #e4e4e0; position: sticky; top: 0; z-index: 10; }\n.app-header strong { font-size: 14px; }\n.app-header nav { display: flex; gap: 6px; flex-wrap: wrap; }\n.app-header a { color: #555; text-decoration: none; font-size: 13px; padding: 6px 10px; border-radius: 6px; }\n.app-header a.active, .app-header a:hover { color: #111; background: #f0f0ec; }\n.stage { flex: 1; overflow: auto; padding: 32px; display: flex; justify-content: center; align-items: flex-start; }\n',
    'README.md': `# ${options.title || '设计稿'} · React 工程\n\n由界舟设计 D2C 生成。\n\n## 运行\n\n\`\`\`bash\nnpm install\nnpm run dev\n\`\`\`\n\n生产构建：\n\n\`\`\`bash\nnpm run build\nnpm run preview\n\`\`\`\n\n## 页面\n\n${pages.map(page => `- ${page.frame.name}：\`src/pages/${page.name}.tsx\``).join('\n')}\n\n## 说明\n\n- 页面为 3–10 个选定画板的静态 React 页面，路由使用 URL hash，不依赖额外路由库。\n- 自动布局容器生成 flex；其余容器使用绝对定位。\n- 图片放在 \`public/assets\`，路径使用工程内相对地址。\n- 阴影/模糊、蒙版、组件实例、自定义矢量路径等未完整映射，生成前会给出报告。\n- 交互、表单校验、接口与状态需要在此工程中继续开发。\n`,
    '.gitignore': 'node_modules\ndist\n.DS_Store\n',
  };
  for (const [path, value] of Object.entries(pageFiles)) files[path] = value;
  for (const asset of assets.values()) files[asset.path] = asset.bytes;
  const report: D2CReport = {pages: pages.length, nodes: totalNodes, assets: assets.size, warnings: [...warnings].sort()};
  return {files, report};
}
