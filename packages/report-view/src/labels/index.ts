import type { ReportLanguage } from "@flawdot/core-model";
import { en } from "./en.js";
import { it } from "./it.js";
import type { Labels } from "./types.js";

export type { Labels } from "./types.js";

const BY_LANGUAGE: Readonly<Record<ReportLanguage, Labels>> = { en, it };

/** The texts of the report in its language. */
export const labelsFor = (language: ReportLanguage): Labels => BY_LANGUAGE[language];
