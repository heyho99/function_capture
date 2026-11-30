import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// スマホのカメラ(getUserMedia)はHTTPS必須のため、開発サーバーを自己署名HTTPSで公開する
export default defineConfig({
  base: './',
  plugins: process.env.NO_SSL ? [] : [basicSsl()],
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
});
