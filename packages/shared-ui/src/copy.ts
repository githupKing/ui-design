/** Preserve a direct user gesture on HTTP development sites where Clipboard API is unavailable. */
export async function copyText(text:string){
  if(window.isSecureContext&&navigator.clipboard){try{await navigator.clipboard.writeText(text);return true;}catch{}}
  const focused=document.activeElement as HTMLElement|null,input=document.createElement('textarea');input.value=text;input.setAttribute('aria-label','复制内容');input.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';document.body.appendChild(input);input.select();let copied=false;try{copied=document.execCommand('copy');}catch{}input.remove();focused?.focus();return copied;
}
