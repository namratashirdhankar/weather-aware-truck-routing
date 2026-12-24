import {describe,expect,it} from 'vitest'
import {duration,localDateTime,riskColor,riskLabel,risks} from './format'

describe('formatting',()=>{
  it('rounds travel time with hours and minutes',()=>{
    expect(duration(3650)).toBe('1h 01m')
    expect(duration(3590)).toBe('1h 00m')
  })
  it('formats local date for datetime-local',()=>{
    expect(localDateTime(new Date(2026,11,24,13,15))).toBe('2026-12-24T13:15')
  })
  it('covers every risk state',()=>{
    for(const r of risks){expect(riskColor[r]).toMatch(/^#/);expect(riskLabel[r]).toBeTruthy()}
  })
})
