import {useEffect,useState,useId} from 'react'
import {useQuery} from '@tanstack/react-query'
import {MapPin} from 'lucide-react'
import {getLocations} from '../api'
import type {Location} from '../types'

export function LocationInput({label,value,onChange,disabled}:{
  label:string;value:Location;onChange:(v:Location)=>void;disabled?:boolean
}) {
  const id = useId()
  const [open,setOpen] = useState(false)
  const [term,setTerm] = useState('')
  useEffect(()=>{const timer=setTimeout(()=>setTerm(value.label),300);return()=>clearTimeout(timer)},[value.label])
  const query=useQuery({queryKey:['locations',term],queryFn:({signal})=>getLocations(term,signal),enabled:open&&term.length>=2&&!value.coordinate&&!disabled,staleTime:300000,retry:false})
  return <div className="location-field">
    <label htmlFor={id}>{label}</label>
    <div className="field-with-icon"><MapPin size={16}/><input id={id} type="text" value={value.label}
      required maxLength={150} disabled={disabled} autoComplete="off"
      onFocus={()=>setOpen(true)} onBlur={()=>setOpen(false)}
      onChange={e=>{onChange({label:e.target.value});setOpen(true)}}/></div>
    {open&&!value.coordinate&&!disabled&&term.length>=2&&<div className="suggestions">
      {query.isFetching?<div className="suggestion-note">Searching locations…</div>:query.isError?<div className="suggestion-note">Suggestions unavailable. You can submit a typed location.</div>:
        query.data?.results.length?query.data.results.map(option=><button key={option.label} type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>{onChange(option);setOpen(false)}}><MapPin size={14}/>{option.label}</button>):
        <div className="suggestion-note">No matching suggestions</div>}
    </div>}
  </div>
}
