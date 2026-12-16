import { useEffect, useRef } from 'react';

const PALETTE = ['#1d4ed8', '#c2410c', '#047857', '#7e22ce', '#be123c'];

export interface ChartSeries {
  name: string;
  type: 'line' | 'bar';
  data: Array<number | null>;
  /** Index into the palette: the same option keeps its colour across baseline and scenarios. */
  colorIndex?: number;
  /** Line style tells baseline and scenarios apart without relying on colour. */
  dash?: 'solid' | 'dashed' | 'dotted';
}

/**
 * Thin ECharts wrapper (tree-shaken modules, loaded on demand). The chart is decorative for assistive technology:
 * callers always provide the same numbers as a table and a text summary next to it.
 */
export default function EChart({
  categories,
  series,
  yLabel,
  xLabel,
  ariaLabel,
}: {
  categories: Array<string | number>;
  series: ChartSeries[];
  yLabel: string;
  xLabel?: string;
  ariaLabel: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    let disposed = false;
    let dispose: (() => void) | undefined;
    void (async () => {
      const [core, charts, components, renderers] = await Promise.all([
        import('echarts/core'),
        import('echarts/charts'),
        import('echarts/components'),
        import('echarts/renderers'),
      ]);
      if (disposed) return;
      core.use([
        charts.LineChart,
        charts.BarChart,
        components.GridComponent,
        components.TooltipComponent,
        components.LegendComponent,
        renderers.CanvasRenderer,
      ]);
      const chart = core.init(node);
      chart.setOption({
        animation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        color: PALETTE,
        grid: { left: 8, right: 16, top: 64, bottom: 28, containLabel: true },
        legend: { top: 0, type: 'scroll' },
        tooltip: { trigger: 'axis' },
        xAxis: { type: 'category', data: categories, name: xLabel, nameLocation: 'middle', nameGap: 28 },
        yAxis: { type: 'value', name: yLabel },
        series: series.map(({ colorIndex, dash, ...s }) => {
          const color = colorIndex === undefined ? undefined : PALETTE[colorIndex % PALETTE.length];
          return {
            ...s,
            showSymbol: s.type === 'bar' || categories.length < 25,
            smooth: false,
            ...(color ? { itemStyle: { color }, lineStyle: { type: dash ?? 'solid', color } } : {}),
          };
        }),
      });
      const onResize = () => chart.resize();
      window.addEventListener('resize', onResize);
      dispose = () => {
        window.removeEventListener('resize', onResize);
        chart.dispose();
      };
    })();
    return () => {
      disposed = true;
      dispose?.();
    };
  }, [categories, series, yLabel, xLabel]);
  return <div ref={el} role="img" aria-label={ariaLabel} className="h-72 w-full sm:h-80" />;
}
