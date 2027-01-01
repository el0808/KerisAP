// Ordered presentation metadata. Array position never identifies a physical
// button, a wire report or a device session.
export const feature={performance:0,buttons:1,lighting:2,power:3,firmware:4} as const
type View=keyof typeof feature
type Pose=[number,number,number,number,number,number,number,number,number]
type Page={index:number,view:View,title:string,label:string,capability?:'power',pose:Pose}
const pi=Math.PI,front=132*pi/180,low=22*pi/180

// azimuth, elevation, keys, light, transparency, cell, controller, zoom, thumb
const poses:Record<View|'side',Pose>={
 performance:[front,low,0,0,0,0,0,1.056,0],
 buttons:[0,pi/2,1,0,0,0,0,1.01,0],
 lighting:[.75,.515,0,1,0,0,0,1.10,0],
 power:[front,low,0,0,1,1,0,1.056,0],
 firmware:[front,low,0,0,1,0,1,1.056,0],
 side:[pi/2,5*pi/180,1,0,0,0,0,1.065,1]
}
export const kerisAP={
 model:'keris-wireless-aimpoint',name:'KERIS AP',lowBattery:20,poses,
 buttons:[
  {position:1,slot:0,name:'左键',side:false,anchor:[-14,-34,25]},
  {position:2,slot:1,name:'右键',side:false,anchor:[14,-34,25]},
  {position:3,slot:2,name:'滚轮按下',side:false,anchor:[1.22,-34.5,32]},
  {position:4,slot:4,name:'前侧键',side:true,anchor:[-30.7,-13.3,22.6]},
  {position:5,slot:3,name:'后侧键',side:true,anchor:[-30.38,7.24,25.85]}
 ],
 powerIdle:[1,2,3,5,10,0],powerLow:[10,20,30,40,50],rates:[125,250,500,1000]
}
export const physicalKey=(position:number)=>kerisAP.buttons.find(key=>key.position===position)
export const keyNames=kerisAP.buttons.map(key=>key.name)
function register(view:View,title:string,label:string,capability?:Page['capability']):Page{
 return {index:feature[view],view,title,label,capability,pose:kerisAP.poses[view]}
}
export const pages=[
 register('performance','性能','性能设置'),register('buttons','按键','按键映射'),
 register('lighting','灯光','灯光效果'),register('power','电源','电源管理','power'),
 register('firmware','固件','固件更新')
]
export const visiblePages=(capabilities:{power:boolean})=>pages.filter(p=>!p.capability||capabilities[p.capability]!==false)
export const activePage=(index:number)=>pages.find(p=>p.index===index)??pages[0]
export function poseFor(index:number,position:number){
 return index===feature.buttons&&physicalKey(position)?.side?kerisAP.poses.side:activePage(index).pose
}
