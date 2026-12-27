import React from 'react';

/** Local, decorative geometry: no network, no meaningful text in artwork. */
export function PlannerAccent({ className = '' }) {
  return <svg className={`planner-accent ${className}`} viewBox="0 0 180 100" fill="none" aria-hidden="true">
    <rect x="8" y="12" width="92" height="76" rx="3" fill="#faf8f2" stroke="#181c2b" strokeWidth="3"/>
    <path d="M8 34H100M30 8V22M76 8V22" stroke="#181c2b" strokeWidth="3"/>
    <path d="M22 49H62M22 62H84M22 75H55" stroke="#3b5bdb" strokeWidth="4"/>
    <circle cx="127" cy="48" r="33" fill="#d8f566" stroke="#181c2b" strokeWidth="3"/>
    <path d="M127 25V48L142 57" stroke="#181c2b" strokeWidth="4"/>
    <path d="M143 88L164 67L174 88Z" fill="#f59f00" stroke="#181c2b" strokeWidth="3"/>
  </svg>;
}

export function DialMarks() {
  return <g stroke="#faf8f2" strokeWidth="2" opacity=".55">
    {Array.from({ length: 24 }, (_, i) => <path key={i} d={i % 6 === 0 ? 'M125 4V14' : 'M125 6V11'} transform={`rotate(${i * 15} 125 125)`}/>)}
  </g>;
}
