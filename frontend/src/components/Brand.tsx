export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="5" fill="#0f172a" />
      <path fill="#fff" d="M4 4h4.4v16H4zM9.8 4h4.4v16H9.8zM15.6 4H20v16h-4.4z" />
      <path fill="#0f172a" d="M5.1 6.5h2.2v5H5.1zM10.9 6.5h2.2v5h-2.2z" />
      <path fill="#2563eb" d="M16.7 12.5h2.2v5h-2.2z" />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="inline-flex items-center gap-2 text-[15px] font-semibold">
      <BrandMark />
      CalcElétrica
    </span>
  );
}
