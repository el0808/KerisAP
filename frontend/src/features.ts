// These indices are view identifiers, not device protocol selectors.
export const feature = {performance:0, buttons:1, lighting:2, power:3, firmware:4} as const
const pi=Math.PI, front=132*pi/180, low=32*pi/180

// Pose dimensions: azimuth, elevation, keys, light, transparency, cell,
// controller, zoom, thumb view. The renderer interpolates the complete pose.
type Pose=[number,number,number,number,number,number,number,number,number]
type Page={index:number,title:string,label:string,capability?:'power',pose:Pose}
export const pages:Page[]=[
  {index:feature.performance,title:'性能',label:'性能设置',pose:[front,low,0,0,0,0,0,1.175,0]},
  {index:feature.buttons,title:'按键',label:'按键映射',pose:[0,pi/2,1,0,0,0,0,1.01,0]},
  {index:feature.lighting,title:'灯光',label:'灯光效果',pose:[.75,.635,0,1,0,0,0,1.14,0]},
  {index:feature.power,title:'电源',label:'电源管理',capability:'power',pose:[front,low,0,0,1,1,0,1.175,0]},
  {index:feature.firmware,title:'固件',label:'固件更新',pose:[front,low,0,0,1,0,1,1.175,0]}
]
export const thumbPose:Pose=[pi/2,5*pi/180,1,0,0,0,0,1.065,1]
export const keyNames=['左键','右键','滚轮按下','前侧键','后侧键'] as const
