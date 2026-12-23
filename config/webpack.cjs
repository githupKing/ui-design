const path = require('node:path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const webpack = require('webpack');
const {projectLinks} = require('./project-links.cjs');
module.exports = (app, directory) => (_env, argv) => {
  const production = argv.mode === 'production';
  const shell = app === 'shell';
  const offset=production?0:Number(process.env.DESIGN_DEV_PORT_OFFSET||0);
  if(!Number.isInteger(offset)||offset<0||offset>50000)throw new Error('Invalid DESIGN_DEV_PORT_OFFSET');
  const port = { shell: 3000+offset, editor: 7101+offset, viewer: 7102+offset }[app];
  return {
    mode: production ? 'production' : 'development',
    context: directory,
    entry: './src/main.tsx',
    output: {
      path: path.resolve(directory, 'dist'), filename: '[name].[contenthash:8].js',
      publicPath: production ? (shell ? '/shell/' : '/micro/' + app + '/') : 'http://localhost:' + port + '/',
      workerPublicPath: shell ? '/shell/' : '/micro/'+app+'/',
      ...(shell ? {} : { library: { name: 'design-' + app, type: 'umd' } }),
      uniqueName: 'design-' + app, chunkLoadingGlobal: 'webpackJsonp_design_' + app,
      globalObject: "typeof window === 'undefined' ? self : window", clean: true,
    },
    resolve: { extensions: ['.tsx', '.ts', '.js'], alias: {
      'konva$': path.resolve(__dirname, 'konva-singleton.cjs'),
      'design-konva-vendor$': require.resolve('konva', { paths: [path.resolve(__dirname, '../packages/renderer-konva')] }),
    } },
    module: { rules: [
      { test: /\.tsx?$/, exclude: /node_modules/, use: { loader: 'ts-loader', options: {
        configFile: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true,
        compilerOptions: { noEmit: false },
      } } },
      { test: /\.module\.css$/, use: ['style-loader', { loader: 'css-loader', options: {
        modules: { namedExport: false, localIdentName: production ? '[hash:base64:8]' : '[name]__[local]__[hash:base64:4]' },
      } }] },
      { test: /\.css$/, include: /@fontsource-variable/, use: ['style-loader','css-loader'] },
      { test: /LICENSE$/, include: /@fontsource-variable/, type: 'asset/resource', generator: { filename: '[contenthash:16].font.LICENSE.txt' } },
      { test: /\.(png|jpe?g|webp|woff2)$/, type: 'asset/resource' },
    ] },
    optimization: { runtimeChunk: false, splitChunks: false },
    plugins: [
      ...(shell ? projectLinks(webpack) : []),
      new HtmlWebpackPlugin({ template: './index.html', scriptLoading: 'blocking', favicon: path.resolve(__dirname, '../assets/brand/jiezhou/jiezhou-favicon-v1.png') }),
      new webpack.DefinePlugin({ __DESIGN_PRODUCTION__: JSON.stringify(production),__DESIGN_EDITOR_ENTRY__:JSON.stringify('http://localhost:'+(7101+offset)+'/'),__DESIGN_VIEWER_ENTRY__:JSON.stringify('http://localhost:'+(7102+offset)+'/') }),
    ],
    devtool: production ? false : 'source-map',
    performance: { hints: false },
    devServer: {
      host: 'localhost', port, allowedHosts: ['localhost', '127.0.0.1'],
      historyApiFallback: { disableDotRule: false }, hot: false, liveReload: shell,
      headers: shell ? {} : { 'Access-Control-Allow-Origin': 'http://localhost:'+(3000+offset) },
      proxy: shell ? [{ context: ['/api'], target: process.env.DESIGN_API_PROXY||'http://127.0.0.1:8888', changeOrigin: false },...['editor','viewer'].map((name,index)=>({context:['/micro/'+name+'/'],target:'http://localhost:'+(7101+offset+index),pathRewrite:{['^/micro/'+name]:''},changeOrigin:false}))] : [],
      client: shell ? { overlay: true } : false,
    },
  };
};
