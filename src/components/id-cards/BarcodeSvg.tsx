import React from "react";
import { getCode128Pattern } from "../../lib/id-card-pdf";

export function BarcodeSvg({
  text,
  width = 90,
  height = 16,
  className = "",
}: {
  text: string;
  width?: number;
  height?: number;
  className?: string;
}) {
  const pattern = getCode128Pattern(text || "SAMPLE");
  const totalUnits = pattern.reduce((a, b) => a + b, 0) || 1;
  const unitWidth = width / totalUnits;

  let currentX = 0;
  const rects: React.ReactNode[] = [];
  pattern.forEach((w, i) => {
    const isBar = i % 2 === 0;
    const barW = w * unitWidth;
    if (isBar) {
      rects.push(
        <rect
          key={i}
          x={Number(currentX.toFixed(2))}
          y={0}
          width={Number(barW.toFixed(2))}
          height={height}
          fill="#000000"
        />
      );
    }
    currentX += barW;
  });

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      shapeRendering="crispEdges"
    >
      {rects}
    </svg>
  );
}
