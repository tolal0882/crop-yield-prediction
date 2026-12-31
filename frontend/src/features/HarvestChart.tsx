import { useEffect, useRef } from "react";
import { init, use } from "echarts/core";
import { LineChart, ScatterChart, BarChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  AriaComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

use([
  LineChart,
  ScatterChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  AriaComponent,
  CanvasRenderer,
]);

export function DataChart({
  option,
  label,
}: {
  option: Parameters<ReturnType<typeof init>["setOption"]>[0];
  label: string;
}) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!element.current) return;
    const chart = init(element.current);
    chart.setOption(option);
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(element.current);
    return () => {
      resize.disconnect();
      chart.dispose();
    };
  }, [option]);
  return <div className="chart" ref={element} role="img" aria-label={label} />;
}

export default function HarvestChart({
  records,
}: {
  records: { date: string; kg: number }[];
}) {
  return (
    <DataChart
      label="Verified harvest weight by date"
      option={{
        aria: { enabled: true },
        tooltip: { trigger: "axis" },
        grid: { left: 52, right: 24, top: 20, bottom: 38 },
        xAxis: { type: "category", data: records.map((record) => record.date) },
        yAxis: { type: "value", name: "kg" },
        series: [
          {
            type: "line",
            data: records.map((record) => record.kg),
            smooth: true,
            itemStyle: { color: "#54865d" },
            areaStyle: { opacity: 0.12 },
          },
        ],
      }}
    />
  );
}
