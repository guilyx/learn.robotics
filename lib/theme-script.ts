/** Shared by the server layout (inline script) and the client theme store. No "use client" on purpose. */
export const THEME_KEY = "learnrobotics:theme";

/** Inline script for <head>: applies the saved theme before the page paints. */
export const THEME_SCRIPT = `(function(){try{var p=localStorage.getItem("${THEME_KEY}")||"system";var d=p==="dark"||(p==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light"}catch(e){}})();`;
