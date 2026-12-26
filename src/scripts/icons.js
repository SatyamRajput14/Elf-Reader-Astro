const shapes={
brand:'<path d="M2 5q5-1 10 3 5-4 10-3v14q-5-1-10 2-5-3-10-2zM12 8v13"/><path d="M5 2.8q4 0 7 2.6 3-2.6 7-2.6"/>',
library:'<path d="M3 4h4v16H3zM10 4h3v16h-3zM16 5l3-1 3 15-3 1z"/>',
mark:'<path d="M6 3h12v18l-6-4-6 4z"/>',plus:'<path d="M12 5v14M5 12h14"/>',
zoom:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5M7 10h6M10 7v6"/>',
settings:'<path d="M3 7h7m5 0h6M3 17h2m5 0h11"/><circle cx="12" cy="7" r="2.5"/><circle cx="7" cy="17" r="2.5"/>',
left:'<path d="m14 6-6 6 6 6"/>',right:'<path d="m10 6 6 6-6 6"/>',book:'<path d="M3 5q5-1 9 2 4-3 9-2v14q-5-1-9 2-4-3-9-2zM12 7v14"/>',
pen:'<path d="m5 14 9-10a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3l-9 9zM6 15l-2 5 5-3M13 7l5 5"/>',
sound:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14"/>',mute:'<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
close:'<path d="m6 6 12 12m0-12L6 18"/>',trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15"/>'
};
export function icons(root=document){for(const i of root.querySelectorAll('[data-icon]'))i.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+shapes[i.dataset.icon]+'</svg>'}

