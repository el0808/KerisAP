const icons={
pen:'<path d="m4 15-1.6 6.5L9 20 22 7l-5-5ZM14.5 5 19 9.5" stroke-width="2.3"/>',
devices:'<path d="M11 17H2V4h18v5M6 21h5m-2-4v4"/><rect x="14" y="10.5" width="8" height="11.5" rx="3.8"/><path d="M18 11v3"/>',
usb:'<path d="M12 19V3m-2.6 2.5L12 2l2.6 3.5M6 10v3l6 3m6-7v2l-6 3"/><rect x="16.6" y="6.5" width="2.8" height="2.8"/><circle cx="12" cy="20" r="1.9"/><circle cx="6" cy="8.8" r="1.4"/>',
air:'<path d="M3 8a14 14 0 0 1 18 0M6.5 12a9 9 0 0 1 11 0M10 16a3 3 0 0 1 4 0"/><circle cx="12" cy="19" r=".8"/>',
firmware:'<path d="M9 6H5v14h14V6h-4M12 2v12m-4-4 4 4 4-4M8.5 17h7"/>',
board:'<rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>',
dongle:'<path d="M8 11V2h8v9M7 11h10a1 1 0 0 1 1 1v7a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-7a1 1 0 0 1 1-1ZM10.5 5v2m3-2v2"/>',
refresh:'<path d="M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 14-3l3 4M20 15a8.5 8.5 0 0 1-14 3l-3-4"/>',
arrow:'<path d="m9 5 7 7-7 7"/>',
meter:'<path d="M3 18a10 10 0 1 1 18 0H3Z"/><path d="m12 14 5-6M5 11l2 1m4-6v2m8 4-1 1"/><circle cx="12" cy="14" r="1"/>',
buttons:'<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 2v8m-7 0h14"/>',
light:'<path d="m12 2 9 5v10l-9 5-9-5V7ZM8 10l4-3 4 3v4l-4 3-4-3Zm4-8v5m0 10v5m-9-5 5-3m8-4 5-3M3 7l5 3m8 4 5 3"/>',
power:'<path d="M9.3 5H3v14h6.3m5.4 0H20V5h-5.3M22 10v4M13 3l-5 10h4l-1 8 5-10h-4z"/>',
gear:'<circle cx="12" cy="12" r="3.1"/><path d="M10 2h4l.7 2.4 2 .9 2.4-1.1 2.5 3.6-1.8 1.8.2 2.4 2 1.5-1.4 4-2.6-.1-1.6 1.5.1 2.2-4.5.9-1.2-2.1-2.2-.6-2.1 1.4-3-3 1.2-2.1-.8-2.1-2.1-1 .6-4.1 2.5-.3 1.3-1.9-.5-2 3.8-1.8z"/>',
tune:'<path d="M4 6h9m4 0h3M4 12h4m4 0h8M4 18h8m4 0h4"/><circle cx="15" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>',
check:'<path d="m5 12 4 4L20 5"/>',minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14m-7-7v14"/>',
info:'<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5m0-9v.6"/>',
back:'<path d="M20 12H4m7-7-7 7 7 7"/>'
}
const icon=(name,size=17)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" aria-hidden="true">'+icons[name]+'</svg>'
const emblem='M0 31 24 47 17 34 37 43 65 18C78 5 91 1 123 1 93 11 62 28 37 54L48 68C32 60 26 51 19 44L26 55C13 50 6 42 0 31ZM42 54C61 38 99 16 128 12L123 19C98 28 75 38 54 54 65 57 79 63 88 59 94 55 100 46 104 38L71 48 121 24C115 38 103 60 94 65 85 70 62 66 42 54Z'
export { icons, icon, emblem }
