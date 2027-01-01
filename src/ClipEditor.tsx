import {
  AbsoluteFill,
  Series,
  Img,
  Video,
  useCurrentFrame,
  interpolate,
} from "remotion";

export const FPS = 30;

export type ClipItem = {
  type: "video" | "image";
  src: string;
  caption?: string;
  durationSec?: number;
};

type Props = {
  title: string;
  transition: "none" | "fade";
  items: ClipItem[];
};

const absoluteUrl = (url: string) =>
  url.startsWith("http") ? url : `http://127.0.0.1:8787${url}`;

export const framesOfItem = (item: ClipItem) => {
  const sec = item.durationSec ?? (item.type === "image" ? 3 : 5);
  return Math.max(15, Math.round(sec * FPS));
};

export const totalFramesOf = (items: ClipItem[]) =>
  Math.max(1, items.reduce((sum, it) => sum + framesOfItem(it), 0));

const ClipShot: React.FC<{ item: ClipItem; transition: "none" | "fade" }> = ({
  item,
  transition,
}) => {
  const frame = useCurrentFrame();
  const frames = framesOfItem(item);
  const fade = Math.min(10, Math.floor(frames / 3));

  const opacity =
    transition === "fade"
      ? interpolate(
          frame,
          [0, fade, frames - fade, frames],
          [0, 1, 1, 0.85],
          { extrapolateRight: "clamp" }
        )
      : 1;

  return (
    <AbsoluteFill style={{ backgroundColor: "#050810", opacity }}>
      {item.type === "video" ? (
        <Video
          src={absoluteUrl(item.src)}
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <Img
          src={absoluteUrl(item.src)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      )}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 180,
          background:
            "linear-gradient(180deg, rgba(5,8,16,0) 0%, rgba(5,8,16,0.85) 100%)",
        }}
      />
      {item.caption ? (
        <div
          style={{
            position: "absolute",
            left: 60,
            right: 60,
            bottom: 48,
            color: "#ffffff",
            fontSize: 34,
            fontWeight: 600,
            lineHeight: 1.5,
            textShadow: "0 2px 12px rgba(0,0,0,0.8)",
          }}
        >
          {item.caption}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export const ClipEditor: React.FC<Props> = ({ title, transition, items }) => {
  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#050810",
        fontFamily:
          '"Noto Sans CJK SC", "Noto Sans CJK HK", system-ui, -apple-system, sans-serif',
      }}
    >
      <Series>
        {items.map((item, i) => (
          <Series.Sequence key={i} durationInFrames={framesOfItem(item)}>
            <ClipShot item={item} transition={transition} />
          </Series.Sequence>
        ))}
      </Series>
      {title ? (
        <div
          style={{
            position: "absolute",
            top: 36,
            left: 48,
            padding: "10px 20px",
            borderRadius: 14,
            background: "rgba(11,16,32,0.72)",
            color: "#7dd3fc",
            fontSize: 28,
            fontWeight: 700,
            backdropFilter: "blur(6px)",
          }}
        >
          {title}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
