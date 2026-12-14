export function BrandMark({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="2" width="36" height="36" rx="8" fill="#0B1F3A" />
      <rect x="4.5" y="4.5" width="31" height="31" rx="6" stroke="#3B82F6" strokeOpacity="0.45" strokeWidth="1" />
      <path
        d="M11 13.5C11 12.6716 11.6716 12 12.5 12H18.5C19.3284 12 20 12.6716 20 13.5V27.5C20 27.5 18.2 26 15.5 26C12.8 26 11 27.5 11 27.5V13.5Z"
        stroke="#FFFFFF"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M29 13.5C29 12.6716 28.3284 12 27.5 12H21.5C20.6716 12 20 12.6716 20 13.5V27.5C20 27.5 21.8 26 24.5 26C27.2 26 29 27.5 29 27.5V13.5Z"
        stroke="#FFFFFF"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M20 9V12" stroke="#60A5FA" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}
