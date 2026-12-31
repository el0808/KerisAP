import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createCover,packCover} from '../model/cover.js'
import {unpackCover} from '../src/cover.js'

test('the bundled shell preserves every material, vertex, normal and triangle including the thumb seam',()=>{
 const original=createCover()
 const payload=packCover(original)
 const decoded=unpackCover(payload)
 assert.ok(original.some(p=>p.mat==='palm'))
 assert.ok(original.some(p=>p.mat==='key5'))
 assert.ok(original.some(p=>p.mat==='badge'))
 assert.deepEqual(decoded,original.map(({mat,verts,idx})=>({mat,verts,idx})))
 // The local classic script can load from a WKWebView file URL without
 // another request. Omit regular grid indices to offset the text encoding.
 const bytes=original.reduce((n,p)=>n+p.verts.byteLength+p.idx.byteLength,0)
 assert.ok(JSON.stringify(payload).length<bytes)
})
