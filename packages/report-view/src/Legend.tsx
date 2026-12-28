import { SEVERITIES } from "@flawdot/core-model";
import { DEFAULT_THEME, type MarkTheme } from "@flawdot/annotation/browser";
import type { Labels } from "./labels/index.js";

export interface LegendProps {
  labels: Labels;
  theme?: MarkTheme | undefined;
}

/**
 * The key of the sizes of the circles. The size is one of two codes for the severity (the other is the word beside it),
 * so the colour is never the only thing that tells the three apart.
 */
export function Legend({ labels, theme = DEFAULT_THEME }: LegendProps) {
  return (
    <ul className="fd-legend" aria-label={labels.plate.legend}>
      {SEVERITIES.map((severity) => (
        <li key={severity} className="fd-legend__item">
          <span
            className="fd-legend__disc"
            aria-hidden="true"
            style={{
              width: theme.legend.discDiameters[severity],
              height: theme.legend.discDiameters[severity],
              background: theme.colors[severity],
            }}
          />
          {labels.severity[severity]}
        </li>
      ))}
    </ul>
  );
}
