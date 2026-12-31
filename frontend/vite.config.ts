import {readFileSync} from 'node:fs'
import {defineConfig} from 'vite'
import {createCover,packCover} from './model/cover.js'

// Keep the large numeric payload out of the JS heap until the model is visible.
// The data block is inert and uses the same file URL and CSP as the local page.
function embedCover(html:string) {
  const marker='<div id="app">'
  if(!html.includes(marker))throw new Error('Missing application root')
  const data=JSON.stringify(packCover(createCover())).replaceAll('<','\\u003c')
  return html.replace(marker,'<script id="keris-cover" type="application/json">'+data+'</script>\n'+marker)
}

// Classic script + local CSS also work over file:// in WKWebView.
export default defineConfig({
  base: './',
  plugins: [{
    name: 'keris-cover',
    transformIndexHtml: embedCover,
    generateBundle() {
      const page=readFileSync(new URL('./public/index.html',import.meta.url),'utf8')
      this.emitFile({type:'asset',fileName:'index.html',source:embedCover(page)})
    }
  }],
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
