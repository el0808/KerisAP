import {bytes} from '../cover.js'

function read(name){
 const node=document.getElementById('model-'+name)
 if(!node?.textContent)throw Error('Missing model block '+name)
 return bytes(node.textContent)
}

export function visibilityTable(){
 const table=read('visibility')
 if(table.byteLength!==720*181)throw Error('Invalid visibility map')
 return new Uint8Array(table)
}

// CPU fallback keeps decoded arrays. WebGL uploads each batch once and lets
// JS reclaim the typed arrays, even if the user has visited the X-ray views.
export function ensureMeshes(target,transparent,store=part=>part){
 if(!target.length){
  const mesh=decode(read('keris.mesh'))
  target.push(store(mesh[0]))
 }
 if(transparent&&target.length===1){
  const mesh=decode(read('interior.mesh'))
  for(const layer of mesh.slice(1))target.push(store(layer))
 }
}

// Mesh files contain JSON metadata, then 6 signed delta streams and one local index stream per patch.
function decode(raw) {
 const header=new DataView(raw).getUint32(0,true)
 const {index,colors}=JSON.parse(new TextDecoder().decode(new Uint8Array(raw,4,header)))
 const values=new Int16Array(raw,4+header+(header%2))
 const mesh=[[],[],[],[]]
 let offset=0
 for(const [layer,mat,,size,count] of index){
  if(!mesh[layer]||!colors[mat]||size>65535||count%3||offset+size*6+count>values.length)
   throw Error('Invalid mesh header')
  const packed=new Int16Array(size*6)
  for(let c=0;c<6;c++){
   let n=0
   for(let i=c;i<packed.length;i+=6)packed[i]=n+=values[offset++]
  }
  const idx=new Uint16Array(count)
  let id=0
  for(let i=0;i<count;i++){
   id=(id+values[offset++])&65535
   if(id>=size)throw Error('Invalid mesh index')
   idx[i]=id
  }
  mesh[layer].push({mat,packed,idx,color:colors[mat]})
 }
 if(offset!==values.length)throw Error('Unexpected trailing mesh data')
 return mesh
}
