// Farm plans: one concrete plan per protocol, generated from the protocol's
// own record — its category, its chains, its TVL and its age. A plan is six
// steps. Every step names the action, what it costs and how long it takes,
// because a plan a reader cannot price or schedule is a slogan, not a plan.
//
// The shape is the same for every protocol (set up, take the core position,
// use the protocol a second way, widen or repeat, season the position, then
// claim hygiene and records), and the words are the category's: a lending
// market is supplied and borrowed against, a bridge is crossed in both
// directions, a staking protocol is staked and its receipt put to work. The
// capital is sized off the protocol's TVL, the gas off its first chain, and
// the holding period off its age: younger protocols get the longer window.

import type { SnapshotProtocol } from './model.ts';

/** The gas a small transaction costs on a chain, as the plan states it. */
function gasFor(chain: string): string {
  switch (chain) {
    case 'Ethereum':
      return '$6-12';
    case 'Solana':
      return 'under $0.50';
    case 'Base':
    case 'Arbitrum':
    case 'Optimism':
    case 'Linea':
    case 'Scroll':
      return '$0.50-2';
    case 'BSC':
      return '$0.30-1';
    case 'Polygon':
      return 'under $0.50';
    case 'Avalanche':
      return '$0.50-1.50';
    default:
      return '$1-3';
  }
}

/** The capital one farm position carries, sized off the protocol's own TVL. */
function capitalFor(tvl: number): number {
  if (tvl >= 5_000_000_000) return 500;
  if (tvl >= 1_000_000_000) return 250;
  if (tvl >= 250_000_000) return 150;
  if (tvl >= 50_000_000) return 100;
  return 50;
}

/** How long a position must season, from the protocol's age: younger gets longer. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 90;
  if (age < 365) return 60;
  if (age < 730) return 45;
  return 30;
}

/**
 * Chains a farm step can actually be carried out on with a wallet and a
 * stablecoin position. UTXO chains (Bitcoin, Zcash, Doge, Litecoin) are
 * where bridged assets come from, not where a vault deposit happens, so a
 * protocol that names one alongside a smart-contract chain is farmed on
 * the smart-contract chain; one that names only a UTXO chain keeps it.
 */
const UTXO_CHAINS = new Set(['Bitcoin', 'Zcash', 'Doge', 'Litecoin']);

/** The chain a plan is carried out on: first named, UTXO chains last. */
function firstChain(p: SnapshotProtocol): string {
  return p.chains.find((x) => !UTXO_CHAINS.has(x)) ?? p.chains[0] ?? 'its main chain';
}

/** A second chain for the widen-the-position step, same rule as firstChain. */
function secondChain(p: SnapshotProtocol, chain: string): string | null {
  const rest = p.chains.filter((x) => x !== chain);
  return rest.find((x) => !UTXO_CHAINS.has(x)) ?? rest[0] ?? null;
}

/** "a Base app", "an Ethereum app": the article the chain's name takes. */
function article(word: string): string {
  return /^[AEIOU]/.test(word) ? 'an' : 'a';
}

/** The category's playbook: core position, second use, weekly rhythm and closing check. */
function playbook(p: SnapshotProtocol, capital: number, chain: string): { core: string; second: string; weekly: string; closing: string } {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('bridge')) {
    // Cross between two chains the snapshot itself names, and no others: a
    // step that invents a chain the record does not carry (bridging "from
    // Arbitrum" through a canonical bridge whose record names only
    // Ethereum) is a plan a reader cannot follow. The one exception is a
    // canonical bridge recorded on Ethereum alone, where the network on
    // the other side is the one the protocol's own name states — Base
    // Bridge serves Base, Scroll Bridge serves Scroll — and the step says
    // the snapshot records the Ethereum side. A bridge recorded only on a
    // UTXO chain carries that chain's asset across, not USDC into it.
    const named = p.chains.filter((x) => !UTXO_CHAINS.has(x));
    let core: string;
    if (named.length >= 2) {
      const src = named.includes('Ethereum') ? 'Ethereum' : named[0]!;
      const dest = named.find((x) => x !== src)!;
      core = `Bridge $${capital} of USDC from ${src} to ${dest} through ${n}, then make one swap with the bridged funds in ${article(dest)} ${dest} app so the crossing ends in real activity, not a parked balance.`;
    } else if (named.length === 1 && named[0] === 'Ethereum') {
      const dest = n.replace(/\s*(txBridge|Bridge|Gateway)$/i, '').trim();
      core = dest && dest !== n
        ? `Bridge $${capital} of USDC from Ethereum to ${dest} through ${n} — the snapshot records the Ethereum side of the bridge — then make one swap with the bridged funds in ${article(dest)} ${dest} app so the crossing ends in real activity, not a parked balance.`
        : `Bridge $${capital} of USDC from Ethereum across ${n} to the network it serves, then make one swap with the bridged funds there so the crossing ends in real activity, not a parked balance.`;
    } else if (named.length === 1) {
      core = `Bridge $${capital} of USDC from ${named[0]} across ${n} to the network on the other side, then make one swap with the bridged funds there so the crossing ends in real activity, not a parked balance.`;
    } else {
      const asset = p.chains[0] ?? 'Bitcoin';
      core = `Bridge $${capital} worth of ${asset === 'Bitcoin' ? 'BTC' : asset} through ${n} into its bridged form on the destination network, and keep the bridged balance in the farming wallet rather than selling it on arrival.`;
    }
    return {
      core,
      second: `After 7 days, bridge about a fifth of the amount back through ${n} the other way; a one-way trip looks like an exit, and crossing back is what makes the wallet read as a bridge user rather than a passer-through.`,
      weekly: `Cross a small amount, about $${Math.max(10, Math.round(capital / 10))}, in whichever direction you have not used lately; a bridge wallet that only ever crosses once is indistinguishable from a transfer.`,
      closing: `Check ${n}'s own site for a points or quests page and keep the transaction hashes from both directions; bridge claims, when they come, are settled from the crossing record itself.`,
    };
  }
  if (c.includes('liquid staking') || c.includes('restaking') || c.includes('restaked') || c === 'staking') {
    return {
      core: `Stake $${capital} of the chain's native asset through ${n} on ${chain} and keep the liquid receipt token in the same wallet; unstaking early forfeits the whole point of the position.`,
      second: `Put half of the receipt token to work as collateral in a ${chain} lending market or a receipt-token pool, so the stake earns a second layer of tracked activity while it seasons.`,
      weekly: `Claim any staking rewards ${n} has accrued and restake them into the same position; a receipt balance that grows by compounding reads differently from one that was bought once.`,
      closing: `Check ${n}'s own rewards page for a points programme and keep the receipt token's balance history; staking claims are settled from balances over time, not from a single deposit.`,
    };
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      core: `Supply $${capital} of USDC to ${n} on ${chain} as a lender and leave the deposit untouched; lenders who churn in and out are the first filtered out of points snapshots.`,
      second: `Borrow about 20% of the deposit's value against it for one week, then repay in full; a clean borrow-and-repay cycle is tracked activity, and the interest on $${Math.round(capital / 5)} for a week is the whole cost.`,
      weekly: `Top the supply up by about $${Math.max(10, Math.round(capital / 10))} or roll the small borrow once more; a lender whose balance only ever falls looks like an exit in progress.`,
      closing: `Check ${n}'s own rewards page for lender points and any safety-module staking it offers; if it stakes its own future token for insurance, that page is where it will say so.`,
    };
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) {
    return {
      core: `Deposit $${capital} of USDC as margin on ${n} and open one small position, about a fifth of the margin, hedged or tightly stopped; size is not the signal, completed trades are.`,
      second: `Close and reopen a small position once a week for four weeks to build a real trading history on ${n}; four weeks of modest volume reads as a user, one large trade reads as a farm.`,
      weekly: `Trade one small position, win or lose, and let at least one position sit open overnight; volume tallied per epoch rewards traders who return, not one-session visitors.`,
      closing: `Check ${n}'s own site for a trading-points or season page and note which epoch your trades fell in; these programmes settle by epoch, and the log is your proof.`,
    };
  }
  if (c.includes('dex') || c.includes('amm') || c.includes('swap')) {
    return {
      core: `Swap $${capital} of USDC into a major pair on ${n} on ${chain}, then provide the proceeds as liquidity to that pair's main pool and keep the LP position open.`,
      second: `Make one extra swap a week through ${n}, rotating between two pairs; a wallet that swaps the same pair both ways in one sitting reads as wash volume, and programmes filter for exactly that.`,
      weekly: `Swap about $${Math.max(10, Math.round(capital / 10))} through a pair you have not used before on ${n}; breadth across pairs is the cheapest signal of a genuine user.`,
      closing: `Check ${n}'s own site for a points or liquidity-mining page and any gauge votes it runs; DEX programmes usually announce epochs there first, not on social media.`,
    };
  }
  if (c.includes('rwa')) {
    return {
      core: `Subscribe $${capital} through ${n} on ${chain} for its yield-bearing asset and hold it in the farming wallet; RWA positions are scored on assets held over time, not on transactions.`,
      second: `Claim or compound the yield once a month rather than selling the position; a holder who compounds reads as an investor, and monthly claims keep the wallet active.`,
      weekly: `No weekly trade is needed here: check the position and ${n}'s published yield once a week and leave it alone; for RWA, an untouched wallet with a growing balance is the signal.`,
      closing: `Keep ${n}'s subscription confirmations and yield statements with the farm log; RWA holders are usually reached through the product's own holder records.`,
    };
  }
  if (c.includes('curator') || c.includes('allocator')) {
    return {
      core: `Deposit $${capital} into one of ${n}'s curated vaults on ${chain} and keep the vault shares; curator vaults score depositors on capital at work across their rebalances.`,
      second: `Read the curator's monthly reallocation note for your vault and leave the position through at least one rebalance; depositors who sit through rebalances are the ones vault programmes keep.`,
      weekly: `Check the vault's allocation page once a week for a rebalance or a new market added; being deposited before a rebalance, not after it, is the position that counts.`,
      closing: `Check whether ${n} or the vault's own platform runs a points programme for depositors, and keep your share-balance history; curator rewards settle from vault records.`,
    };
  }
  if (c.includes('leveraged')) {
    return {
      core: `Open one small leveraged farming position on ${n} with about $${capital} of collateral, at the lowest leverage offered; liquidation ends the farm, so the position is sized to survive a bad week.`,
      second: `Check the position's health factor twice a week and top up collateral if it drifts toward the liquidation line; five minutes of monitoring is the real cost of this farm.`,
      weekly: `Harvest any farming rewards the position has earned and restake or bank them; an unharvested rewards balance is the first thing a wind-down loses.`,
      closing: `Keep a written unwind trigger — the health factor at which you add collateral or close — in the farm log; leveraged farms are lost by hesitation, not by markets.`,
    };
  }
  if (c.includes('basis')) {
    return {
      core: `Deposit $${capital} of USDC into ${n}'s basis vault on ${chain} and keep the shares; basis vaults score time-weighted deposits, so the position should simply sit and accrue.`,
      second: `Leave the deposit untouched through two funding cycles and claim the yield once; withdrawing between cycles resets the time-weighting that the score is built on.`,
      weekly: `Read ${n}'s funding-rate report once a week and leave the deposit alone; a basis position that survives a negative-funding week is the behaviour the vault wants.`,
      closing: `Keep the deposit receipt and the dates of the funding cycles you sat through; basis rewards, when they come, are paid on time-weighted balances.`,
    };
  }
  if (c.includes('privacy')) {
    return {
      core: `Deposit $${capital} into ${n}'s shielded pool on ${chain} from the farming wallet and leave the funds shielded; privacy protocols score shielded balances held, not transaction counts.`,
      second: `Make one shielded transfer a week inside ${n} between your own two wallets; steady shielded activity, in modest amounts, is the usage these programmes look for.`,
      weekly: `Move a small amount, about $${Math.max(10, Math.round(capital / 10))}, through the shielded pool and back to the shielded side; regular small flows read as use, one large deposit reads as parking.`,
      closing: `Keep your viewing-key records and deposit notes offline with the farm log; for a privacy protocol, your own records are the only proof of activity you will ever have.`,
    };
  }
  if (c.includes('insurance')) {
    return {
      core: `Buy $${capital} of cover from ${n} on ${chain} against a position you actually hold elsewhere; a policy on a real exposure is the activity an insurance protocol can verify.`,
      second: `Renew the cover once when it lapses rather than letting the wallet go quiet; two consecutive policy periods read as a customer, not a drive-by.`,
      weekly: `No weekly action is needed: confirm the policy is still active once a week and note its expiry in the farm log so the renewal is never missed.`,
      closing: `Keep both policy documents with the farm log; cover buyers are a small, identifiable set, and the policy record is the whole of the evidence.`,
    };
  }
  if (c.includes('index')) {
    return {
      core: `Mint $${capital} of ${n}'s index product on ${chain} and hold it; index protocols score holders by balance and duration, so the position is bought once and kept.`,
      second: `Add a small top-up, about a fifth of the first mint, after 30 days; a holder who adds reads as conviction and keeps the wallet in the active set.`,
      weekly: `Check the index's composition page once a week for a rebalance and leave your holding untouched through it; holders who sit through rebalances are the durable set.`,
      closing: `Keep the mint confirmations with the farm log; index holders are reached from the product's own holder records, and duration is read from them.`,
    };
  }
  if (c.includes('yield')) {
    return {
      core: `Deposit $${capital} into ${n}'s main vault on ${chain} and keep the vault shares in the farming wallet; yield vaults score depositors on time-weighted balances.`,
      second: `Once a month, claim the vault's yield and redeposit it into the same vault; compounding depositors are visibly different from set-and-forget wallets in the vault's own records.`,
      weekly: `Top the vault position up by about $${Math.max(10, Math.round(capital / 10))} when you can; a balance that steps up over a season is the pattern vault programmes describe when they publish criteria.`,
      closing: `Check ${n}'s own site for a points programme for depositors and keep your share-balance history; vault rewards settle from the vault's records, epoch by epoch.`,
    };
  }
  if (c.includes('prediction')) {
    return {
      core: `Fund ${n} with $${capital} and take one position in its most liquid market on ${chain}; completed positions, win or lose, are what a prediction market can score.`,
      second: `Take one position a week for four weeks, in different markets each time; breadth across markets is the difference between a user and a single bet.`,
      weekly: `Settle any finished positions and take the week's new one in a market you have not traded before; settled history, not open bets, is what a market can verify later.`,
      closing: `Keep a list of the markets you traded and how each settled; prediction-market programmes, when they come, are settled from completed-market records.`,
    };
  }
  return {
    core: `Deposit $${capital} of USDC into ${n} on ${chain} and use its main feature once, end to end; a completed first use is the activity every points programme counts before anything else.`,
    second: `Repeat the core action once a week in a smaller amount, about a tenth of the first deposit; a weekly rhythm over a season is the pattern that separates farmers from one-day visitors.`,
    weekly: `Repeat ${n}'s main action once, in a small amount, and vary the hour and the size slightly; identical weekly transactions at identical sizes are the first pattern filters remove.`,
    closing: `Check ${n}'s own site for a points or rewards page and keep every transaction hash with its date in the farm log; when a programme is announced, the log is how you prove the season you farmed.`,
  };
}

/**
 * One protocol's farm plan: six steps, each with its cost and its time,
 * derived from the protocol's category, chains, TVL and age.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = firstChain(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p.tvl_usd);
  const hold = holdDaysFor(age);
  const { core, second, weekly, closing } = playbook(p, capital, chain);
  const multi = secondChain(p, chain);

  const steps: string[] = [];
  steps.push(
    `Set up a fresh wallet for ${p.name} alone and fund it on ${chain} with the position money plus gas. Cost: ${gas} for the first transactions. Time: 10 minutes, once.`,
  );
  steps.push(`${core} Cost: $${capital} of capital plus ${gas} of gas. Time: 15 minutes to set up.`);
  steps.push(`${second} Cost: ${gas} of gas per action. Time: 10 minutes a week.`);
  if (multi !== null) {
    steps.push(
      `Open a second, smaller position on ${multi}, where ${p.name} also runs: about a quarter of the ${chain} amount. Using a protocol on two of its chains is the clearest sign of a real user rather than a single-chain drive-by. Cost: about $${Math.round(capital / 4)} plus ${gasFor(multi)} of gas. Time: 15 minutes.`,
    );
  } else {
    steps.push(`${weekly} Cost: ${gas} of gas. Time: 10 minutes a week.`);
  }
  steps.push(
    `Season the position for at least ${hold} days before withdrawing anything, so the wallet's activity spans a full season of ${p.name}'s records rather than a single week. Cost: the $${capital} stays in the position. Time: ${hold} days.`,
  );
  steps.push(`${closing} Cost: nothing to check, and never pay anyone to claim. Time: 10 minutes a month.`);
  return steps;
}
