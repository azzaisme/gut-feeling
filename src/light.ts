import {T} from './art'
import {surge} from './rhythm.ts'

// Display-space gains for soft tissue beyond the working area, diffuse
// fill from the canopy, and colour reflected into the surface channels.
export const palette=[
 [0xffffff,0,0x46ecdb],[0x56d699,0x06352d,0x76f383],[0xa76fd4,0x241341,0xbb86ff],
 [0xf79795,0x270e24,0xf8b375],[0xffa039,0x331603,0xffb239],[0x4bd3ea,0x053c4d,0x84efff],
 [0xf05024,0x280916,0xff5225],[0x634191,0x150e2c,0xd47aff],[0x86bafb,0x0e2248,0xcee6ff],
 [0xff8a74,0x391329,0xff9384],[0x85bb56,0x102f23,0xbaff49],[0xe34160,0x210824,0xff4779]
].map(row=>row.map(c=>new T.Color(c).convertLinearToSRGB()))
export const canopy={value:new T.Color()},fillLight={value:new T.Color()},channel={value:new T.Vector4()}
export function lightDistrict(z){
 const [gain,fill,river]=palette[z.index]
 canopy.value.copy(gain)
 fillLight.value.copy(fill)
 const tidal=[4,8,11].includes(z.index)
 const intensity=!z.index?0:tidal?(surge(z) ? .86 : .42):.6
 channel.value.set(river.r,river.g,river.b,intensity)
}
