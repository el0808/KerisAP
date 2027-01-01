// Only the preview can select an alternative preset. Neither palette nor
// motion parameters are part of a settings patch sent to the host.
const standard={
 beam:58,mirror:74,satin:72,weight:165,inertia:440,
 accent:'#eb0031',texture:true,size:100,face:'inherit',slant:20,spacing:'clamp(16px,2.82cqw,42px)',
 duration:{page:780,buttons:1040,side:820}
}
const ice={
 ...standard,accent:'#008bbd',face:'KerisOptE1,system-ui,sans-serif',slant:14,spacing:'clamp(16px,3.1cqw,44px)',
 duration:{page:640,buttons:900,side:720}
}
export const themes={standard,ice}
export type Theme=keyof typeof themes
export function applyTheme(shell:HTMLElement,theme:Theme){
 const design=themes[theme]
 const style=shell.style
 style.setProperty('--scarlet',design.accent)
 style.setProperty('--scaleAP',String(design.size/100))
 style.setProperty('--noise',String(design.texture?.105:0))
 style.setProperty('--pad',design.spacing)
 style.setProperty('--tile-angle',design.slant+'deg')
 style.setProperty('--page-duration',design.duration.page+'ms')
 style.fontFamily=design.face
 return design
}
