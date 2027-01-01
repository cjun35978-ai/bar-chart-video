import { Composition, CalculateMetadataFunction } from "remotion";
import { BarChartGrowth } from "./BarChartGrowth";
import { StoryboardComic, FRAMES_PER_SCENE } from "./StoryboardComic";
import { ClipEditor, totalFramesOf, ClipItem } from "./ClipEditor";

const defaultData = [
  { label: "Q1", value: 120 },
  { label: "Q2", value: 260 },
  { label: "Q3", value: 420 },
  { label: "Q4", value: 680 },
];

type ComicProps = {
  title: string;
  scenes: { caption: string; imageUrl: string }[];
};

const comicMetadata: CalculateMetadataFunction<ComicProps> = ({ props }) => ({
  durationInFrames: Math.max(1, props.scenes?.length || 1) * FRAMES_PER_SCENE,
});

type ClipProps = {
  title: string;
  transition: "none" | "fade";
  items: ClipItem[];
};

const clipMetadata: CalculateMetadataFunction<ClipProps> = ({ props }) => ({
  durationInFrames: totalFramesOf(props.items || []),
});

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="BarChartGrowth"
        component={BarChartGrowth}
        durationInFrames={150}
        fps={30}
        width={1280}
        height={720}
        defaultProps={{
          title: "季度销售额增长",
          data: defaultData,
        }}
      />
      <Composition
        id="StoryboardComic"
        component={StoryboardComic}
        calculateMetadata={comicMetadata}
        fps={30}
        width={1280}
        height={720}
        defaultProps={{
          title: "分镜短片",
          scenes: [{ caption: "场景一", imageUrl: "" }],
        }}
      />
      <Composition
        id="ClipEditor"
        component={ClipEditor}
        calculateMetadata={clipMetadata}
        fps={30}
        width={1280}
        height={720}
        defaultProps={{
          title: "剪辑成片",
          transition: "fade",
          items: [{ type: "image", src: "", caption: "", durationSec: 3 }],
        }}
      />
    </>
  );
};
