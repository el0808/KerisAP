// Diagnostic only, run in a new Node process for each cold assembly sample.
// Reports JS geometry generation in isolation. It does not time WebKit or USB.
import {createHash} from 'node:crypto'
import {assembly} from '../src/geometry.js'

if(!global.gc)throw Error('Run node --expose-gc tests/geometry-study.mjs')
global.gc()
const start=process.memoryUsage()
const t=performance.now()
const parts=assembly()
const millis=performance.now()-t
const end=process.memoryUsage()
const digest=createHash('sha256')
let bytes=0,capacity=0
for(const {group,mat,verts,idx} of parts){
 digest.update(group).update(mat).update(verts).update(idx)
 bytes+=verts.byteLength+idx.byteLength
 capacity+=verts.buffer.byteLength+idx.buffer.byteLength
}
console.log(JSON.stringify({
 node:process.version,millis:+millis.toFixed(3),parts:parts.length,bytes,capacity,
 rssDelta:end.rss-start.rss,heapDelta:end.heapUsed-start.heapUsed,
 backingDelta:end.arrayBuffers-start.arrayBuffers,sha256:digest.digest('hex')
}))
