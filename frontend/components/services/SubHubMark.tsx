export function SubHubMark({ size = 24 }: { size?: number }) {
  return (
    <img
      src="/brand/subhub-mark.svg"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      style={{ flexShrink: 0, display: "block", borderRadius: 6 }}
    />
  );
}
