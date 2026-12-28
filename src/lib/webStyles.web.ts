// Page-level CSS for the website only. React Native styles cannot reach these
// browser defaults, so a small style sheet is added once when the app loads.
const css = `
  /* Browsers draw a thick black focus ring inside text boxes, which cut
     across the letters. The boxes already sit in clearly marked fields. */
  input, textarea, select { outline: none !important; }
  input:focus, textarea:focus { caret-color: #1D4ED8; }

  /* Thin, visible scrollbars, so a computer user can see there is more. */
  * { scrollbar-width: thin; scrollbar-color: #CBD5E1 transparent; }
  ::-webkit-scrollbar { width: 8px; height: 8px; }
  ::-webkit-scrollbar-thumb { background: #CBD5E1; border-radius: 8px; }
  ::-webkit-scrollbar-track { background: transparent; }
`;

if (typeof document !== 'undefined' && !document.getElementById('rockserv-web-css')) {
  const style = document.createElement('style');
  style.id = 'rockserv-web-css';
  style.textContent = css;
  document.head.appendChild(style);
}

export {};
