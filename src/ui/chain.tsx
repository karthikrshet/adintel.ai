import { linksOf, sayLink, type Diagnosis, type Link, type Part } from "@/engine";

export const LINK_NAMES: Record<Link, { short: string; long: string; unit: string }> = {
  price: { short: "Price", long: "Price of the ad", unit: "for 1,000 views" },
  ad: { short: "Ad", long: "The ad", unit: "of viewers click" },
  page: { short: "Page", long: "The page", unit: "of clicks buy" },
  basket: { short: "Basket", long: "The basket", unit: "per order" },
};

export type State = "fine" | "broken" | "better" | "unknown";

const BROKEN = { stopped: "page", page: "page", "ad-worn": "ad", "ad-changed": "ad", price: "price", basket: "basket" } as const;

export function stateOf(part: Part, d: Diagnosis | null): State {
  if (d?.cause && BROKEN[d.cause] === part.link) return "broken";
  if (part.before === null || part.after === null) return "unknown";
  if (!part.moved) return "fine";
  const good = part.link === "price" ? part.after < part.before : part.after > part.before;
  return good ? "better" : "broken";
}

/** Four links of a chain. A broken one stands open. */
export function Chain({ states, size = 28, label }: { states: State[]; size?: number; label: string }) {
  const [w, h] = [size * 1.75, size];
  const step = w * 0.74;
  const stroke = Math.max(2.5, size * 0.15);
  return (
    <svg className="chain" width={step * (states.length - 1) + w + 4} height={h + size * 0.5} viewBox={`-2 ${-size * 0.25} ${step * (states.length - 1) + w + 4} ${h + size * 0.5}`} role="img" aria-label={label}>
      {states.map((state, i) => {
        const x = i * step;
        const r = h / 2 - stroke / 2;
        const [left, right, top, bottom] = [x + stroke / 2, x + w - stroke / 2, stroke / 2, h - stroke / 2];
        const whole = `M${left + r} ${top}H${right - r}A${r} ${r} 0 0 1 ${right - r} ${bottom}H${left + r}A${r} ${r} 0 0 1 ${left + r} ${top}Z`;
        const gap = w * 0.17;
        const open = `M${x + w / 2 + gap} ${top}H${right - r}A${r} ${r} 0 0 1 ${right - r} ${bottom}H${left + r}A${r} ${r} 0 0 1 ${left + r} ${top}H${x + w / 2 - gap}`;
        return (
          <g key={i} className={`link ${state}`} transform={state === "broken" ? `rotate(-9 ${x + w / 2} ${h / 2})` : undefined}>
            <path d={state === "broken" ? open : whole} fill="none" strokeWidth={stroke} strokeLinecap="round" />
          </g>
        );
      })}
    </svg>
  );
}

const WORDS: Record<State, string> = { fine: "fine", broken: "broken", better: "better than before", unknown: "unknown" };

export function CampaignChain({ diagnosis, size }: { diagnosis: Diagnosis | null; size?: number }) {
  if (!diagnosis) return null;
  const states = diagnosis.parts.map((part) => stateOf(part, diagnosis));
  return <Chain states={states} {...(size && { size })} label={diagnosis.parts.map((p, i) => `${LINK_NAMES[p.link as Link].long}: ${WORDS[states[i]!]}`).join(", ")} />;
}

/** The same chain, large, with the numbers under every link. */
export function ChainWithNumbers({ diagnosis, currency }: { diagnosis: Diagnosis; currency: string }) {
  return (
    <ol className="bigchain" style={{ "--links": linksOf(diagnosis.goal).length } as React.CSSProperties}>
      {diagnosis.parts.map((part) => {
        const link = part.link as Link;
        const state = stateOf(part, diagnosis);
        return (
          <li key={link} className={state}>
            <Chain states={[state]} size={44} label={WORDS[state]} />
            <strong>{LINK_NAMES[link].long}</strong>
            <span className="now">{sayLink(part.seen?.after ?? part.after, link, currency)}</span>
            <span className="unit">{LINK_NAMES[link].unit}</span>
            <span className="was">{part.before === null ? "" : `before: ${sayLink(part.seen?.before ?? part.before, link, currency)}`}</span>
          </li>
        );
      })}
    </ol>
  );
}
