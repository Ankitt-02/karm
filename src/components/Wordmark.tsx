export function Wordmark() {
  return (
    <div className="flex items-baseline gap-3">
      <span
        className="font-editorial text-[1.5rem] font-semibold tracking-[-0.03em] text-[#F5F2EA] select-none"
        aria-label="KARM"
      >
        KARM<span className="text-[#B9E982]">.</span>
      </span>
      <span className="hidden text-xs tracking-wide text-[#93A0B0] xl:inline">
        Your actions. Your rewards.
      </span>
    </div>
  );
}
