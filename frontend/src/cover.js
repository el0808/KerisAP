// Regular strips share the exact same triangle order in the model and viewer.
// Molded side keys and the underside have custom topology, stored verbatim.
export function gridIndices(nx,ny){
 const idx=new Uint16Array(nx*ny*6)
 let k=0
 for(let row=0;row<ny;row++)for(let col=0;col<nx;col++){
  const i=row*(nx+1)+col
  idx[k++]=i;idx[k++]=i+1;idx[k++]=i+nx+2
  idx[k++]=i;idx[k++]=i+nx+2;idx[k++]=i+nx+1
 }
 return idx
}

export function bytes(text){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(text).buffer
 const data=atob(text),out=new Uint8Array(data.length)
 for(let i=0;i<data.length;i++)out[i]=data.charCodeAt(i)
 return out.buffer
}

export function unpackCover(patches){
 return patches.map(([mat,points,faces])=>{
  const verts=new Float32Array(bytes(points))
  const idx=typeof faces==='number'?gridIndices(faces,verts.length/(6*(faces+1))-1):new Uint16Array(bytes(faces))
  return {mat,verts,idx}
 })
}
