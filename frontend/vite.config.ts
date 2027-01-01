import {readFileSync} from 'node:fs'
import {defineConfig} from 'vite'
import {gunzipSync} from 'node:zlib'

// Classic local scripts work on the minimum WKWebView. Decode only the data
// needed for the current view, without file requests or DecompressionStream.
function embedModel(html:string) {
  const marker='<div id="app">'
  if(!html.includes(marker))throw new Error('Missing application root')
  const payload=['keris.mesh','interior.mesh','visibility'].map(name=>{
    const data=gunzipSync(readFileSync(new URL('./model/studio/'+name+'.gz',import.meta.url)))
    return '<script type="application/octet-stream" id="model-'+name+'">'+data.toString('base64')+'</script>'
  })
  return html.replace(marker,payload.join('\n')+'\n'+marker)
}

// Classic script + local CSS also work over file:// in WKWebView.
export default defineConfig({
  base: './',
  plugins: [{
    name: 'keris-model',
    transformIndexHtml: embedModel,
    generateBundle() {
      const page=readFileSync(new URL('./public/index.html',import.meta.url),'utf8')
      this.emitFile({type:'asset',fileName:'index.html',source:embedModel(page)})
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
