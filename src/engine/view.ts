import { analyse, type Analysis } from "./analyse";
import { outcome, withoutAnswered, type Answered, type Outcome } from "./answers";
import { brief, type Brief } from "./brief";
import type { CampaignInfo, Row, Settings } from "./types";

export interface View {
  analysis: Analysis | null;
  answers: Answered[];
  outcomes: Outcome[];
  brief: Brief | null;
}

/** What the screens show. The demo calls it in the browser, and the server for everybody else. */
export function view(rows: Row[], campaigns: CampaignInfo[], answers: Answered[], settings: Settings): View {
  const analysis = analyse(rows, campaigns, settings);
  if (!analysis) return { analysis: null, answers, outcomes: [], brief: null };
  return {
    analysis,
    answers,
    outcomes: answers.slice(0, 30).map((x) => outcome(x, rows, settings, analysis.to)),
    brief: brief(withoutAnswered(analysis, answers)),
  };
}
