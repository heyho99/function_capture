import { defineConfig, loadEnv } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { aiPlugin } from './server/ai-plugin.js';

// スマホのカメラ(getUserMedia)はHTTPS必須のため、開発サーバーを自己署名HTTPSで公開する
export default defineConfig(({ mode }) => {
  // 第3引数 '' で VITE_ 接頭辞なしの変数も読む(サーバー側専用。ブラウザには出ない)
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: './',
    plugins: [...(process.env.NO_SSL ? [] : [basicSsl()]), aiPlugin(env)],
    server: { host: true, port: 5173 },
    preview: { host: true, port: 4173 },
  };
});
