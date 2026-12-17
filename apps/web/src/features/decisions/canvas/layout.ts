/** Where each node sits on the decision flow canvas, and the curves that join them. Pure, so it is testable. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Counts {
  options: number;
  factors: number;
  variableRows: number;
  /** Baseline plus the active scenarios. */
  scenarios: number;
  projections: number;
  actionRows: number;
}

export const MAX_FACTOR_ROWS = 8;
export const MAX_VARIABLE_ROWS = 8;
export const MAX_SCENARIO_ROWS = 4;
export const MAX_ACTION_ROWS = 3;

export interface Layout {
  width: number;
  height: number;
  root: Rect;
  factors: Rect;
  options: Rect[];
  variables: Rect;
  scenarios: Rect;
  projections: Rect[];
  comparison: Rect;
  action: Rect;
  /** SVG path data for each connector. */
  edges: string[];
}

const COL = { one: 24, two: 360, three: 720, four: 1056 } as const;
const GAP = 36;

const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const dx = Math.max(40, Math.abs(x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
};
const down = (x1: number, y1: number, x2: number, y2: number) => {
  const dy = Math.max(24, (y2 - y1) / 2);
  return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
};

export function layoutOf(c: Counts): Layout {
  const root: Rect = { x: COL.one, y: 40, w: 272, h: 236 };
  const factors: Rect = {
    x: COL.one,
    y: root.y + root.h + GAP,
    w: 272,
    h: 64 + Math.max(1, Math.min(c.factors, MAX_FACTOR_ROWS)) * 30 + (c.factors > MAX_FACTOR_ROWS ? 24 : 0),
  };
  const options: Rect[] = Array.from({ length: Math.max(1, c.options) }, (_, i) => ({
    x: COL.two,
    y: 24 + i * 140,
    w: 296,
    h: 120,
  }));
  const varRows = Math.max(1, Math.min(c.variableRows, MAX_VARIABLE_ROWS));
  const variables: Rect = {
    x: COL.three,
    y: 24,
    w: 272,
    h: 64 + varRows * 34 + (c.variableRows > MAX_VARIABLE_ROWS ? 28 : 0),
  };
  const scenarios: Rect = {
    x: COL.three,
    y: variables.y + variables.h + GAP,
    w: 272,
    h: 76 + Math.min(c.scenarios, MAX_SCENARIO_ROWS) * 68,
  };
  const projections: Rect[] = Array.from({ length: Math.max(1, c.projections) }, (_, i) => ({
    x: COL.four,
    y: 24 + i * 120,
    w: 248,
    h: 104,
  }));
  const projEnd = projections[projections.length - 1]!;
  const comparison: Rect = {
    x: COL.four,
    y: projEnd.y + projEnd.h + GAP,
    w: 248,
    h: 84 + Math.max(1, c.projections) * 26,
  };
  const action: Rect = {
    x: COL.four,
    y: comparison.y + comparison.h + GAP,
    w: 248,
    h: 112 + Math.min(c.actionRows, MAX_ACTION_ROWS) * 26,
  };

  const mid = (r: Rect) => r.y + r.h / 2;
  const edges: string[] = [
    ...options.map((o) => curve(root.x + root.w, mid(root), o.x, mid(o))),
    down(root.x + root.w / 2, root.y + root.h, factors.x + factors.w / 2, factors.y),
    ...options.map((o) => curve(o.x + o.w, mid(o), variables.x, variables.y + 44)),
    down(
      variables.x + variables.w / 2,
      variables.y + variables.h,
      scenarios.x + scenarios.w / 2,
      scenarios.y,
    ),
    ...projections.map((p) => curve(scenarios.x + scenarios.w, mid(scenarios), p.x, mid(p))),
    down(projEnd.x + projEnd.w / 2, projEnd.y + projEnd.h, comparison.x + comparison.w / 2, comparison.y),
    down(comparison.x + comparison.w / 2, comparison.y + comparison.h, action.x + action.w / 2, action.y),
  ];
  const rects = [root, factors, ...options, variables, scenarios, ...projections, comparison, action];
  return {
    width: COL.four + 248 + 40,
    height: Math.max(...rects.map((r) => r.y + r.h)) + 48,
    root,
    factors,
    options,
    variables,
    scenarios,
    projections,
    comparison,
    action,
    edges,
  };
}
