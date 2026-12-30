import {defineConfig} from 'vite'

// Classic script + local CSS also work over file:// in WKWebView.
export default defineConfig({
  base: './',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'safari16',
    cssMinify: false,
    lib: {
      entry: 'src/main.ts', name: 'KerisApp', formats: ['iife'],
      fileName: () => 'app.js', cssFileName: 'app'
    }
  }
})
