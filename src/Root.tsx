import { Composition } from "remotion";
import { BarChartGrowth } from "./BarChartGrowth";

const defaultData = [
  { label: "Q1", value: 120 },
  { label: "Q2", value: 260 },
  { label: "Q3", value: 420 },
  { label: "Q4", value: 680 },
];

export const RemotionRoot: React.FC = () => {
  return (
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
  );
};
