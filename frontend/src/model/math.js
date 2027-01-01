const pi=Math.PI, sin=Math.sin,cos=Math.cos,pow=Math.pow,abs=Math.abs,min=Math.min,max=Math.max
 const bound=(v,a,b)=>min(b,max(a,v)), mix=(a,b,t)=>a+(b-a)*t
 const curve=(a,b,x)=>{let t=bound((x-a)/(b-a),0,1);return t*t*(3-2*t)}
 const wrap=a=>Math.atan2(sin(a),cos(a))
export {pi,sin,cos,pow,abs,min,max,bound,mix,curve,wrap}
