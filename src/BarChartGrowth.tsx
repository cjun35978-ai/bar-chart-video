import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
} from "remotion";

type Bar = { label: string; value: number };

type Props = {
  title: string;
  data: Bar[];
};

export const BarChartGrowth: React.FC<Props> = ({ title, data }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const maxValue = Math.max(...data.map((d) => d.value));

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#0b1020",
        fontFamily: '"Noto Sans CJK SC", "Noto Sans CJK HK", system-ui, -apple-system, sans-serif',
        padding: 80,
      }}
    >
      <div
        style={{
          color: "#ffffff",
          fontSize: 56,
          fontWeight: 800,
          marginBottom: 60,
          letterSpacing: 1,
          opacity: interpolate(frame, [0, 18], [0, 1], {
            extrapolateRight: "clamp",
          }),
          transform: `translateY(${interpolate(frame, [0, 18], [18, 0], {
            extrapolateRight: "clamp",
          })}px)`,
        }}
      >
        {title}
      </div>

      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-around",
          gap: 40,
          borderBottom: "4px solid rgba(255,255,255,0.25)",
          paddingBottom: 20,
        }}
      >
        {data.map((bar, i) => {
          const delay = i * 8;
          const grow = spring({
            frame: frame - delay,
            fps,
            config: { damping: 24, stiffness: 80, mass: 0.9 },
          });
          const heightPct = (bar.value / maxValue) * 100;
          const shownValue = Math.round(
            interpolate(grow, [0, 1], [0, bar.value])
          );

          return (
            <div
              key={bar.label}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "flex-end",
                height: "100%",
              }}
            >
              <div
                style={{
                  color: "#7dd3fc",
                  fontSize: 40,
                  fontWeight: 700,
                  marginBottom: 16,
                  opacity: grow,
                }}
              >
                {shownValue}
              </div>
              <div
                style={{
                  width: "70%",
                  height: `${heightPct * grow}%`,
                  background:
                    "linear-gradient(180deg, #38bdf8 0%, #2563eb 100%)",
                  borderRadius: "16px 16px 0 0",
                  boxShadow: "0 0 40px rgba(56,189,248,0.35)",
                }}
              />
              <div
                style={{
                  color: "rgba(255,255,255,0.85)",
                  fontSize: 34,
                  marginTop: 20,
                  fontWeight: 600,
                }}
              >
                {bar.label}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
