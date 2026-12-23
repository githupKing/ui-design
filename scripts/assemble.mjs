import { cp, mkdir, readdir, rm } from 'node:fs/promises';
// Discard the obsolete optional binary from incremental builds.
await rm('dist/micro/editor/lanhu-v37.265ec8d0.bin',{force:true});
// A locally configured sponsorship image can be replaced or withdrawn.
const previousCodes = await readdir('dist/shell/support').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return [];
});
for (const file of previousCodes) {
  if (/^(wechat|alipay)-[a-f0-9]{16}\.(png|jpe?g)$/.test(file)) {
    await rm('dist/shell/support/' + file, {force:true});
  }
}
for (const app of ['shell', 'editor', 'viewer']) {
  const dest = app === 'shell' ? 'dist/shell' : 'dist/micro/' + app;
  await mkdir(dest, { recursive: true });
  await cp('apps/' + app + '/dist', dest, { recursive: true });
}
console.log('Deployment assets assembled in dist/');
