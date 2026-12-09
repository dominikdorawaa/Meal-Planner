const PLATES: Array<[number, number]> = [
  [10, 24], [10, 50], [10, 76], [30, 37], [50, 50], [70, 37], [90, 50], [90, 76],
];

export function LogoM({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="-0.5 13.5 102.5 73" aria-hidden="true" focusable="false" className={className}>
      <g className="fill-on-surface">
        {PLATES.map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="10.2" />)}
      </g>
      <path className="fill-today" d="M82.5 34.5C82.5 22.5 89.5 16 101.5 16C101.5 28 94.5 34.5 82.5 34.5Z" />
    </svg>
  );
}

export function LogoWordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-baseline font-headline tracking-tight text-on-surface ${className}`.trim()}>
      <span className="sr-only">Mealories</span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        <LogoM className="h-[0.72em] w-auto mr-[0.05em] self-baseline" />
        <span className="font-extrabold">eal</span>
        <span className="font-normal">ories</span>
      </span>
    </span>
  );
}
