const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

// Only explicitly supported files are public. Never expose the directory or pass the environment to the client.
function loadProjectLinks(source, dir) {
  let sourceUrl = '';
  if (source) {
    const url = new URL(source);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      throw new Error('DESIGN_SOURCE_URL must be a public HTTPS source URL without credentials, query or fragment');
    sourceUrl = url.href;
  }
  const assets = new Map();
  const codes = [];
  for (const [channel, label] of [['wechat', '微信'], ['alipay', '支付宝']]) {
    const inputs = ['png', 'jpg', 'jpeg'].filter(ext => fs.existsSync(path.join(dir, channel + '.' + ext)));
    if (inputs.length > 1) throw new Error('Only one image per payment method is allowed: ' + channel);
    if (!inputs.length) continue;
    const ext = inputs[0];
    const input = path.join(dir, channel + '.' + ext);
    const stat = fs.lstatSync(input);
    if (!stat.isFile() || stat.size > 2 * 1024 * 1024) throw new Error('Expected a regular image up to 2 MiB: ' + channel);
    const bytes = fs.readFileSync(input);
    const signature = ext === 'png' ? '89504e470d0a1a0a' : 'ffd8ff';
    if (!bytes.subarray(0, signature.length / 2).equals(Buffer.from(signature, 'hex')))
      throw new Error('Unsupported image content: ' + channel);
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0,16);
    const file = 'support/' + channel + '-' + hash + '.' + ext;
    assets.set(file, bytes);
    codes.push({label, file});
  }
  return {sourceUrl, codes, assets};
}

function projectLinks(webpack) {
  const {sourceUrl, codes, assets} = loadProjectLinks(
    process.env.DESIGN_SOURCE_URL, process.env.DESIGN_SUPPORT_DIR || path.resolve(__dirname, '../.local/support')
  );
  return [
    new webpack.DefinePlugin({__DESIGN_PROJECT_LINKS__: JSON.stringify({sourceUrl, codes})}),
    {apply(compiler) {
      compiler.hooks.thisCompilation.tap('ProjectLinks', compilation => {
        compilation.hooks.processAssets.tap({
          name: 'ProjectLinks', stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL,
        }, () => {
          for (const [file, bytes] of assets) compilation.emitAsset(file, new webpack.sources.RawSource(bytes));
        });
      });
    }},
  ];
}
module.exports = {loadProjectLinks, projectLinks};
