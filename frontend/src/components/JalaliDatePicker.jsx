import { useEffect, useRef, useState } from 'react';
import {
  JMONTHS, JWDAYS_SHORT, j2g, jMonthLen, todayJ,
  faNumNoSep,
} from '../utils/jalali.js';

export default function JalaliDatePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [ym, setYm] = useState([value[0], value[1]]);
  const wrapRef = useRef(null);

  useEffect(() => { setYm([value[0], value[1]]); }, [value]);

  useEffect(() => {
    if (!open) return;
    const h = e => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, [open]);

  const [ty, tm, td] = todayJ();
  const [jy, jm] = ym;
  const len = jMonthLen(jy, jm);
  const [gy, gm, gd] = j2g(jy, jm, 1);
  const startCol = (new Date(gy, gm - 1, gd).getDay() + 1) % 7;

  const nav = (a) => {
    if (a === 'today') { onChange([ty, tm, td]); setOpen(false); return; }
    if (a === 'close') { setOpen(false); return; }
    let y = jy, m = jm;
    if (a === 'pm') { m--; if (m < 1) { m = 12; y--; } }
    else if (a === 'nm') { m++; if (m > 12) { m = 1; y++; } }
    else if (a === 'py') y--;
    else if (a === 'ny') y++;
    setYm([y, m]);
  };

  const days = [];
  for (let i = 0; i < startCol; i++) days.push(<span key={'e' + i} className="dp-empty" />);
  for (let d = 1; d <= len; d++) {
    const isSel = value[0] === jy && value[1] === jm && value[2] === d;
    const isToday = ty === jy && tm === jm && td === d;
    days.push(
      <button key={d} type="button"
        className={'dp-day' + (isSel ? ' selected' : isToday ? ' today' : '')}
        onClick={() => { onChange([jy, jm, d]); setOpen(false); }}>
        {faNumNoSep(d)}
      </button>
    );
  }

  return (
    <div className="date-wrap" ref={wrapRef}>
      <button type="button" className="date-btn"
        onClick={e => { e.stopPropagation(); setOpen(o => !o); }}>
        <span>{faNumNoSep(value[2])} {JMONTHS[value[1] - 1]} {faNumNoSep(value[0])}</span>
        <span className="date-icon">📅</span>
      </button>
      {open && (
        <div className="date-popup">
          <div className="dp-head">
            <button type="button" className="dp-nav" onClick={() => nav('py')}>»</button>
            <button type="button" className="dp-nav" onClick={() => nav('pm')}>›</button>
            <div className="dp-title">{JMONTHS[jm - 1]} {faNumNoSep(jy)}</div>
            <button type="button" className="dp-nav" onClick={() => nav('nm')}>‹</button>
            <button type="button" className="dp-nav" onClick={() => nav('ny')}>«</button>
          </div>
          <div className="dp-weekdays">
            {JWDAYS_SHORT.map(w => <span key={w}>{w}</span>)}
          </div>
          <div className="dp-days">{days}</div>
          <div className="dp-foot">
            <button type="button" onClick={() => nav('today')}>امروز</button>
            <button type="button" onClick={() => nav('close')}>بستن</button>
          </div>
        </div>
      )}
    </div>
  );
}