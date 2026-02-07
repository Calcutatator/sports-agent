import { z } from "zod";
import { createAgentApp } from "@lucid-agents/hono";
import { createAgent } from "@lucid-agents/core";
import { http } from "@lucid-agents/http";
import { payments, paymentsFromEnv } from "@lucid-agents/payments";

const agent = await createAgent({
  name: "sports-agent",
  version: "1.0.0",
  description: "Live sports scores and standings from ESPN. NFL, NBA, and Premier League.",
})
  .use(http())
  .use(payments({ config: paymentsFromEnv() }))
  .build();

const { app, addEntrypoint } = await createAgentApp(agent);

const ESPN = "https://site.api.espn.com/apis/site/v2/sports";

function formatGame(event: any) {
  const comp = event.competitions?.[0];
  if (!comp) return null;
  const teams = comp.competitors?.map((c: any) => ({
    name: c.team?.displayName || c.team?.name,
    abbreviation: c.team?.abbreviation,
    score: c.score,
    homeAway: c.homeAway,
    winner: c.winner,
  }));
  return {
    id: event.id,
    name: event.name,
    date: event.date,
    status: event.status?.type?.description,
    teams,
  };
}

// 1. FREE: Overview - today's live scores across sports
addEntrypoint({
  key: "overview",
  description: "Free overview of today's live scores across NFL, NBA, and soccer",
  input: z.object({}),
  price: "0",
  handler: async () => {
    const [nflRes, nbaRes] = await Promise.all([
      fetch(`${ESPN}/football/nfl/scoreboard`),
      fetch(`${ESPN}/basketball/nba/scoreboard`),
    ]);
    const nfl = await nflRes.json();
    const nba = await nbaRes.json();
    return {
      output: {
        status: "succeeded",
        nfl: {
          count: nfl.events?.length || 0,
          games: (nfl.events || []).slice(0, 3).map(formatGame).filter(Boolean),
        },
        nba: {
          count: nba.events?.length || 0,
          games: (nba.events || []).slice(0, 3).map(formatGame).filter(Boolean),
        },
      },
    };
  },
});

// 2. PAID: NFL - full NFL scoreboard
addEntrypoint({
  key: "nfl",
  description: "Full NFL scoreboard with all games and scores",
  input: z.object({}),
  price: "0.001",
  handler: async () => {
    const res = await fetch(`${ESPN}/football/nfl/scoreboard`);
    const data = await res.json();
    const season = data.leagues?.[0]?.season;
    return {
      output: {
        status: "succeeded",
        season: season?.displayName,
        seasonType: season?.type?.name,
        gameCount: data.events?.length || 0,
        games: (data.events || []).map(formatGame).filter(Boolean),
      },
    };
  },
});

// 3. PAID: NBA - full NBA scoreboard
addEntrypoint({
  key: "nba",
  description: "Full NBA scoreboard with all games and scores",
  input: z.object({}),
  price: "0.002",
  handler: async () => {
    const res = await fetch(`${ESPN}/basketball/nba/scoreboard`);
    const data = await res.json();
    const season = data.leagues?.[0]?.season;
    return {
      output: {
        status: "succeeded",
        season: season?.displayName,
        seasonType: season?.type?.name,
        gameCount: data.events?.length || 0,
        games: (data.events || []).map(formatGame).filter(Boolean),
      },
    };
  },
});

// 4. PAID: Soccer - Premier League scoreboard
addEntrypoint({
  key: "soccer",
  description: "English Premier League scoreboard with all matches",
  input: z.object({}),
  price: "0.002",
  handler: async () => {
    const res = await fetch(`${ESPN}/soccer/eng.1/scoreboard`);
    const data = await res.json();
    const season = data.leagues?.[0]?.season;
    return {
      output: {
        status: "succeeded",
        league: "English Premier League",
        season: season?.displayName,
        matchCount: data.events?.length || 0,
        matches: (data.events || []).map(formatGame).filter(Boolean),
      },
    };
  },
});

// 5. PAID: Scores by sport - configurable sport lookup
addEntrypoint({
  key: "scores",
  description: "Live scores for a specific sport and league",
  input: z.object({
    sport: z.enum(["football", "basketball", "soccer", "baseball", "hockey"]),
    league: z.string().default("nfl"),
  }),
  price: "0.003",
  handler: async (ctx) => {
    const input = ctx.input as { sport: string; league: string };
    const leagueMap: Record<string, string> = {
      football: "nfl",
      basketball: "nba",
      soccer: "eng.1",
      baseball: "mlb",
      hockey: "nhl",
    };
    const league = input.league === "nfl" ? leagueMap[input.sport] || input.league : input.league;
    const res = await fetch(`${ESPN}/${input.sport}/${league}/scoreboard`);
    const data = await res.json();
    return {
      output: {
        status: "succeeded",
        sport: input.sport,
        league,
        gameCount: data.events?.length || 0,
        games: (data.events || []).map(formatGame).filter(Boolean),
      },
    };
  },
});

// 6. PAID: Report - comprehensive multi-sport report
addEntrypoint({
  key: "report",
  description: "Comprehensive report across NFL, NBA, and Premier League",
  input: z.object({}),
  price: "0.005",
  handler: async () => {
    const [nflRes, nbaRes, soccerRes] = await Promise.all([
      fetch(`${ESPN}/football/nfl/scoreboard`),
      fetch(`${ESPN}/basketball/nba/scoreboard`),
      fetch(`${ESPN}/soccer/eng.1/scoreboard`),
    ]);
    const nfl = await nflRes.json();
    const nba = await nbaRes.json();
    const soccer = await soccerRes.json();

    return {
      output: {
        status: "succeeded",
        summary: {
          nflGames: nfl.events?.length || 0,
          nbaGames: nba.events?.length || 0,
          soccerMatches: soccer.events?.length || 0,
          totalEvents: (nfl.events?.length || 0) + (nba.events?.length || 0) + (soccer.events?.length || 0),
        },
        nfl: {
          season: nfl.leagues?.[0]?.season?.displayName,
          games: (nfl.events || []).map(formatGame).filter(Boolean),
        },
        nba: {
          season: nba.leagues?.[0]?.season?.displayName,
          games: (nba.events || []).map(formatGame).filter(Boolean),
        },
        soccer: {
          league: "English Premier League",
          matches: (soccer.events || []).map(formatGame).filter(Boolean),
        },
      },
    };
  },
});

export { app };
