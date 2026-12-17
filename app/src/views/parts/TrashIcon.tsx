// Recycle Bin icon: our own drawing (frosted glass bin), crisp at any size.
export function TrashIcon({ size, full }: { size: number; full: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
      <defs>
        <linearGradient id="tb-body" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#c9ced6" stopOpacity=".55" />
          <stop offset=".22" stopColor="#f4f6f9" stopOpacity=".85" />
          <stop offset=".55" stopColor="#dfe3e9" stopOpacity=".6" />
          <stop offset="1" stopColor="#aeb4be" stopOpacity=".7" />
        </linearGradient>
        <linearGradient id="tb-rim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c3c8d0" />
        </linearGradient>
        <linearGradient id="tb-shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".18" />
        </linearGradient>
      </defs>
      {/* body: gently tapered */}
      <path d="M26 30 H102 L95 112 Q94.4 118 88 118 H40 Q33.6 118 33 112 Z" fill="url(#tb-body)" />
      <path d="M26 30 H102 L95 112 Q94.4 118 88 118 H40 Q33.6 118 33 112 Z" fill="url(#tb-shade)" />
      {/* ribs */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const x0 = 38 + i * 10.4;
        const x1 = 41.5 + i * 9;
        return <path key={i} d={`M${x0} 40 L${x1} 108`} stroke="#ffffff" strokeOpacity=".55" strokeWidth="2.2" strokeLinecap="round" />;
      })}
      {full && (
        <g strokeLinejoin="round">
          {/* a sheet standing up at the back, then crumpled wads on top */}
          <path d="M60 30 L57 4 Q57 2 59 2 L83 5 Q85 5.4 84.6 7.4 L80 30 Z" fill="#fbfbf8" stroke="#b9bab3" strokeWidth="1.4" />
          <path d="M62 11 L79 13 M61.5 17 L78 19" stroke="#c9cac3" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M30 31 C27 20 37 12 46 15 C52 9 64 13 63 22 C66 27 63 31 60 31 Z" fill="#f4f4f1" stroke="#b4b5ae" strokeWidth="1.4" />
          <path d="M39 19 L45 24 M50 16 L52 23 M56 21 L53 27" stroke="#acada6" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M70 31 C69 22 78 16 86 19 C93 16 101 23 97 31 Z" fill="#efefeb" stroke="#b4b5ae" strokeWidth="1.4" />
          <path d="M79 22 L84 27 M90 22 L88 28" stroke="#acada6" strokeWidth="1.3" strokeLinecap="round" />
        </g>
      )}
      {/* rim */}
      <rect x="22" y="24" width="84" height="10" rx="5" fill="url(#tb-rim)" />
      <rect x="22" y="24" width="84" height="10" rx="5" fill="none" stroke="#9aa1ab" strokeOpacity=".6" strokeWidth="1" />
      <path d="M33 112 Q33.6 118 40 118 H88 Q94.4 118 95 112" fill="none" stroke="#8c939e" strokeOpacity=".6" strokeWidth="1.5" />
    </svg>
  );
}
