import type { PromptPack } from "../../src/pack.js";

/** A small pack of the tests: the real one is `packs/ui-visual.md` and changes with the text of the prompt. */
export const testPack: PromptPack = {
  id: "ui-visual",
  category: "ui",
  version: "1",
  template: "## Role\nReview the image. At most {{MAX_FINDINGS}}, above {{MIN_CONFIDENCE}}.\n",
  ruleKeys: [
    { key: "weak-hierarchy", label: { en: "Weak hierarchy", it: "Gerarchia debole" } },
    { key: "crowded-layout", label: { en: "Crowded layout", it: "Layout affollato" } },
  ],
};
