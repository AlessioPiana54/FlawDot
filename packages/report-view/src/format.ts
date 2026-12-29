/** Fills `{name}` in a text template. A name that is not given stays as it is; the values are never read as patterns. */
export function fmt(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = values[name];
    return value === undefined ? whole : String(value);
  });
}

/** A confidence of 0..1 as a whole percent. */
export const percent = (confidence: number): number => Math.round(confidence * 100);
