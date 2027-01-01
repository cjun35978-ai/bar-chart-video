import {
  AbsoluteFill,
  Series,
  Img,
  useCurrentFrame,
  interpolate,
} from "remotion";

export const FRAMES_PER_SCENE = 105; // 每场景 3.5 秒 @30fps

type Scene = {
  caption: string;
  imageUrl: string;
};

type Props = {
  title: string;
  scenes: Scene[];
};

const absoluteUrl = (url: string) =>
  url.startsWith("http") ? url : `http://127.0.0.1:8787${url}`;

const SceneShot: React.FC<Scene> = ({ caption, imageUrl }) => {
  const frame = useCurrentFrame();
  // 缓慢推近 + 轻微平移，做出分镜推拉镜头感
  const scale = interpolate(frame, [0, FRAMES_PER_SCENE], [1.06, 1.14], {
    extrapolateRight: "clamp",
  });
  const x = interpolate(frame, [0, FRAMES_PER_SCENE], [0, -18], {
    extrapolateRight: "clamp",
  });
  const opacity = interpolate(frame, [0, 12, FRAMES_PER_SCENE - 12, FRAMES_PER_SCENE], [0, 1, 1, 0.85], {
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#050810", opacity }}>
      <Img
        src={absoluteUrl(imageUrl)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${scale}) translateX(${x}px)`,
        }}
      />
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
      {caption ? (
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
          {caption}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export const StoryboardComic: React.FC<Props> = ({ title, scenes }) => {
  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#050810",
        fontFamily: '"Noto Sans CJK SC", "Noto Sans CJK HK", system-ui, -apple-system, sans-serif',
      }}
    >
      <Series>
        {scenes.map((scene, i) => (
          <Series.Sequence key={i} durationInFrames={FRAMES_PER_SCENE}>
            <SceneShot caption={scene.caption} imageUrl={scene.imageUrl} />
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
