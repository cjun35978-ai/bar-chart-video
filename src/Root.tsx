import { Composition, CalculateMetadataFunction } from "remotion";
import { BarChartGrowth } from "./BarChartGrowth";
import { StoryboardComic, FRAMES_PER_SCENE } from "./StoryboardComic";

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
    </>
  );
};
