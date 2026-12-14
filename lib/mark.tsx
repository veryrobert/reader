export function Mark({ size }: { size: number }) {
  const bar = size * 0.045;
  const heights = [0.18, 0.34, 0.24, 0.42, 0.28, 0.16];
  return (
    <div
      style={{
        width: size,
        height: size,
        background: "#171615",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: bar * 0.9,
      }}
    >
      {heights.map((h, i) => (
        <div
          key={i}
          style={{
            width: bar,
            height: size * h,
            borderRadius: bar,
            background: "#f6f5f1",
          }}
        />
      ))}
    </div>
  );
}
