import type { Risk } from './types'
export const risks: Risk[] = ['low','moderate','high','severe','no_travel','unknown']
export const riskLabel: Record<Risk,string> = {
  low:'Low', moderate:'Moderate', high:'High', severe:'Severe', no_travel:'No travel', unknown:'Unknown',
}
export const riskColor: Record<Risk,string> = {
  low:'#2d9a79',moderate:'#d9ad3d',high:'#e68b39',severe:'#d55350',no_travel:'#7751a5',unknown:'#98a2a7',
}
export const miles = (value: number) => Math.round(value).toLocaleString('en-US')
export function duration(seconds:number) {
  const min = Math.round(seconds/60)
  return `${Math.floor(min/60)}h ${String(min%60).padStart(2,'0')}m`
}
export const timeLabel = (iso: string) => new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(iso))
export function localDateTime(date = new Date(Date.now()+15*60000)) {
  return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
