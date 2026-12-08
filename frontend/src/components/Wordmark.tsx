interface WordmarkProps {
  className?: string;
}

export function Wordmark({ className = '' }: WordmarkProps) {
  return (
    <span className={`font-headline font-extrabold tracking-tight ${className}`.trim()}>
      <span aria-hidden="true">Meal<span className="font-normal">ories</span></span>
      <span className="sr-only">Mealories</span>
    </span>
  );
}
