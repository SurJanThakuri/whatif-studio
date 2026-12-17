import { useEffect, useRef } from 'react';
import type { EChartsType } from 'echarts/core';

const PALETTE = ['#1d4ed8', '#c2410c', '#047857', '#7e22ce', '#be123c'];

export interface ChartSeries {
  name: string;
  type: 'line' | 'bar';
  data: Array<number | null>;
  /** Index into the palette: the same option keeps its colour across baseline and scenarios. */
  colorIndex?: number;
  /** Line style tells baseline and scenarios apart without relying on colour. */
  dash?: 'solid' | 'dashed' | 'dotted';
  /** Faded line, used for "where it was before" reference lines. */
  faded?: boolean;
}

/**
 * Thin ECharts wrapper (tree-shaken modules, loaded on demand). The chart is decorative for assistive technology:
 * callers always provide the same numbers as a table and a text summary next to it.
 * The chart instance is created once and updated in place, so lines glide to new values (for example while a
 * slider is dragged) instead of redrawing; animation is off for people who prefer reduced motion.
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
  const chart = useRef<EChartsType | null>(null);
  const latest = useRef({ categories, series, yLabel, xLabel });
  latest.current = { categories, series, yLabel, xLabel };

  const draw = () => {
    const c = chart.current;
    if (!c) return;
    const { categories: cats, series: ss, yLabel: y, xLabel: x } = latest.current;
    c.setOption(
      {
        animation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        animationDuration: 350,
        animationDurationUpdate: 300,
        color: PALETTE,
        grid: { left: 8, right: 16, top: 64, bottom: 28, containLabel: true },
        legend: { top: 0, type: 'scroll' },
        tooltip: { trigger: 'axis' },
        xAxis: { type: 'category', data: cats, name: x, nameLocation: 'middle', nameGap: 28 },
        yAxis: { type: 'value', name: y, nameTextStyle: { align: 'left' } },
        series: ss.map(({ colorIndex, dash, faded, ...s }) => {
          const color = colorIndex === undefined ? undefined : PALETTE[colorIndex % PALETTE.length];
          return {
            ...s,
            showSymbol: s.type === 'bar' || cats.length < 25,
            smooth: false,
            ...(color
              ? {
                  itemStyle: { color, opacity: faded ? 0.45 : 1 },
                  lineStyle: { type: dash ?? 'solid', color, opacity: faded ? 0.45 : 1 },
                }
              : {}),
          };
        }),
      },
      { replaceMerge: ['series'] },
    );
  };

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
      chart.current = core.init(node);
      draw();
      const onResize = () => chart.current?.resize();
      window.addEventListener('resize', onResize);
      dispose = () => {
        window.removeEventListener('resize', onResize);
        chart.current?.dispose();
        chart.current = null;
      };
    })();
    return () => {
      disposed = true;
      dispose?.();
    };
  }, []);

  useEffect(draw);
  return <div ref={el} role="img" aria-label={ariaLabel} className="h-72 w-full sm:h-80" />;
}
