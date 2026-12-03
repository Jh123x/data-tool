import React from "react";
import { Composition } from "remotion";
import { FlowVideo } from "./scenes/FlowVideo";
import { FLOWS } from "./scenes/flowConfigs";
import { DURATION, FPS, HEIGHT, WIDTH } from "./scenes/consts";

const toCompositionId = (id: string) =>
  id
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");

export const RemotionRoot: React.FC = () => {
  return (
    <>
      {FLOWS.map((flow) => (
        <Composition
          key={flow.id}
          id={toCompositionId(flow.id)}
          component={FlowVideo}
          durationInFrames={DURATION}
          fps={FPS}
          width={WIDTH}
          height={HEIGHT}
          defaultProps={{ flow }}
        />
      ))}
    </>
  );
};
