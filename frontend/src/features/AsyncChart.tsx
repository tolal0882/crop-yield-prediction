import { lazy, Suspense, type ComponentProps } from "react";
import { Loading } from "../components/glass/Feedback";
import type { DataChart as ChartComponent } from "./HarvestChart";

const Chart = lazy(() =>
  import("./HarvestChart").then(({ DataChart }) => ({ default: DataChart })),
);

export function DataChart(props: ComponentProps<typeof ChartComponent>) {
  return (
    <Suspense fallback={<Loading />}>
      <Chart {...props} />
    </Suspense>
  );
}
