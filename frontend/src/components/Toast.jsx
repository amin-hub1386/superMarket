import { useEffect, useState } from 'react';

let toastHandler = null;

export function toast(msg) {
  if (toastHandler) toastHandler(msg);
}

export default function Toast() {
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    toastHandler = m => {
      setMsg(m);
      clearTimeout(toast._tm);
      toast._tm = setTimeout(() => setMsg(null), 2400);
    };
    return () => { toastHandler = null; };
  }, []);

  return (
    <div id="toast" className={msg ? 'show' : ''}>{msg || ''}</div>
  );
}