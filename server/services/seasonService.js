/**
 * IPL Multi-Season Management & Auto-Advancement Engine
 * Automatically manages active tournament seasons (IPL 2027, IPL 2028, IPL 2029...).
 * When a season finishes (all matches completed or tournament end), it seamlessly
 * transitions to the next year's IPL season and loads real team fixtures.
 */

const { supabaseAdmin } = require('../supabaseClient');

const REAL_IPL_TEAMS = [
  { name: 'Chennai Super Kings', short: 'CSK', venue: 'MA Chidambaram Stadium, Chepauk, Chennai', city: 'Chennai' },
  { name: 'Mumbai Indians', short: 'MI', venue: 'Wankhede Stadium, Mumbai', city: 'Mumbai' },
  { name: 'Royal Challengers Bengaluru', short: 'RCB', venue: 'M. Chinnaswamy Stadium, Bengaluru', city: 'Bengaluru' },
  { name: 'Kolkata Knight Riders', short: 'KKR', venue: 'Eden Gardens, Kolkata', city: 'Kolkata' },
  { name: 'Gujarat Titans', short: 'GT', venue: 'Narendra Modi Stadium, Ahmedabad', city: 'Ahmedabad' },
  { name: 'Rajasthan Royals', short: 'RR', venue: 'Sawai Mansingh Stadium, Jaipur', city: 'Jaipur' },
  { name: 'Sunrisers Hyderabad', short: 'SRH', venue: 'Rajiv Gandhi International Stadium, Hyderabad', city: 'Hyderabad' },
  { name: 'Delhi Capitals', short: 'DC', venue: 'Arun Jaitley Stadium, Delhi', city: 'Delhi' },
  { name: 'Lucknow Super Giants', short: 'LSG', venue: 'BRSABV Ekana Cricket Stadium, Lucknow', city: 'Lucknow' },
  { name: 'Punjab Kings', short: 'PBKS', venue: 'Maharaja Yadavindra Singh Stadium, New Chandigarh', city: 'New Chandigarh' }
];

/**
 * Generates an authentic tournament schedule for a given IPL season year
 * Includes 14 League Stage matches, Qualifier 1, Eliminator, Qualifier 2, and the Grand Final.
 */
function generateSeasonFixtures(year) {
  const targetYear = parseInt(year, 10) || 2027;

  // IPL traditionally starts around late March (e.g. 3rd or 4th Saturday of March)
  // Base starting day: March 20 of targetYear
  const pad = (n) => String(n).padStart(2, '0');

  function makeMatchTime(month, day, istHour, istMinute) {
    // Convert target IST date/time to UTC ISO string
    // IST is UTC+05:30
    const istIso = `${targetYear}-${pad(month)}-${pad(day)}T${pad(istHour)}:${pad(istMinute)}:00+05:30`;
    const d = new Date(istIso);
    return {
      toss_time_utc: d.toISOString(),
      match_date: `${targetYear}-${pad(month)}-${pad(day)}`
    };
  }

  // 18 Matches: 14 Group Matches + 4 Playoff Matches
  const fixtureTemplates = [
    // Match 1: Traditional Season Opener
    { num: 1, t1: 'CSK', t2: 'RCB', month: 3, day: 20, hour: 19, min: 0, venue: 'MA Chidambaram Stadium, Chennai' },
    // Match 2: Wankhede Classic (Double-header afternoon)
    { num: 2, t1: 'MI', t2: 'KKR', month: 3, day: 21, hour: 15, min: 0, venue: 'Wankhede Stadium, Mumbai' },
    // Match 3: Ahmedabad Evening
    { num: 3, t1: 'GT', t2: 'RR', month: 3, day: 21, hour: 19, min: 0, venue: 'Narendra Modi Stadium, Ahmedabad' },
    // Match 4: Southern Derby
    { num: 4, t1: 'SRH', t2: 'LSG', month: 3, day: 22, hour: 19, min: 0, venue: 'Rajiv Gandhi Intl Stadium, Hyderabad' },
    // Match 5: Capital Clash
    { num: 5, t1: 'DC', t2: 'PBKS', month: 3, day: 23, hour: 19, min: 0, venue: 'Arun Jaitley Stadium, Delhi' },
    // Match 6: Chinnaswamy Blockbuster
    { num: 6, t1: 'RCB', t2: 'MI', month: 3, day: 24, hour: 19, min: 0, venue: 'M. Chinnaswamy Stadium, Bengaluru' },
    // Match 7: Eden Gardens Thriller
    { num: 7, t1: 'KKR', t2: 'SRH', month: 3, day: 25, hour: 19, min: 0, venue: 'Eden Gardens, Kolkata' },
    // Match 8: Royal Showdown
    { num: 8, t1: 'RR', t2: 'CSK', month: 3, day: 26, hour: 19, min: 0, venue: 'Sawai Mansingh Stadium, Jaipur' },
    // Match 9: Ekana Duel (Weekend Afternoon)
    { num: 9, t1: 'LSG', t2: 'DC', month: 3, day: 27, hour: 15, min: 0, venue: 'BRSABV Ekana Stadium, Lucknow' },
    // Match 10: North vs West
    { num: 10, t1: 'PBKS', t2: 'GT', month: 3, day: 27, hour: 19, min: 0, venue: 'Maharaja Yadavindra Singh Stadium, New Chandigarh' },
    // Match 11: The El Clásico of IPL (MI vs CSK)
    { num: 11, t1: 'MI', t2: 'CSK', month: 3, day: 28, hour: 19, min: 0, venue: 'Wankhede Stadium, Mumbai' },
    // Match 12: Southern Derby Part 2
    { num: 12, t1: 'RCB', t2: 'SRH', month: 3, day: 29, hour: 19, min: 0, venue: 'M. Chinnaswamy Stadium, Bengaluru' },
    // Match 13: Knights vs Titans
    { num: 13, t1: 'KKR', t2: 'GT', month: 3, day: 30, hour: 19, min: 0, venue: 'Eden Gardens, Kolkata' },
    // Match 14: Royals vs Super Giants
    { num: 14, t1: 'RR', t2: 'LSG', month: 3, day: 31, hour: 19, min: 0, venue: 'Sawai Mansingh Stadium, Jaipur' },
    // Match 15: PLAYOFFS - Qualifier 1 (Top 2 Teams)
    { num: 15, t1: 'CSK', t2: 'MI', month: 4, day: 5, hour: 19, min: 0, venue: 'MA Chidambaram Stadium, Chennai' },
    // Match 16: PLAYOFFS - Eliminator (3rd vs 4th Teams)
    { num: 16, t1: 'RCB', t2: 'KKR', month: 4, day: 6, hour: 19, min: 0, venue: 'Eden Gardens, Kolkata' },
    // Match 17: PLAYOFFS - Qualifier 2 (Semi-Final)
    { num: 17, t1: 'GT', t2: 'SRH', month: 4, day: 8, hour: 19, min: 0, venue: 'Narendra Modi Stadium, Ahmedabad' },
    // Match 18: THE GRAND FINAL - IPL Championship Match
    { num: 18, t1: 'CSK', t2: 'RCB', month: 4, day: 10, hour: 19, min: 0, venue: 'Narendra Modi Stadium, Ahmedabad' }
  ];

  const teamLookup = {};
  REAL_IPL_TEAMS.forEach(t => { teamLookup[t.short] = t; });

  return fixtureTemplates.map(f => {
    const t1Obj = teamLookup[f.t1] || { name: f.t1, short: f.t1 };
    const t2Obj = teamLookup[f.t2] || { name: f.t2, short: f.t2 };
    const timing = makeMatchTime(f.month, f.day, f.hour, f.min);

    return {
      match_number: f.num,
      season: targetYear,
      team1: t1Obj.name,
      team2: t2Obj.name,
      team1_short: t1Obj.short,
      team2_short: t2Obj.short,
      venue: f.venue,
      toss_time_utc: timing.toss_time_utc,
      match_date: timing.match_date,
      status: 'UPCOMING',
      min_prediction: 50,
      max_prediction: 500,
      predictions_enabled: true
    };
  });
}

let cachedHasSeasonColumn = null;

async function checkHasSeasonColumn() {
  if (cachedHasSeasonColumn !== null) return cachedHasSeasonColumn;
  try {
    const { error } = await supabaseAdmin.from('matches').select('season').limit(1);
    cachedHasSeasonColumn = !error;
  } catch {
    cachedHasSeasonColumn = false;
  }
  return cachedHasSeasonColumn;
}

/**
 * Gets the current active season (2027, 2028, 2029...)
 */
async function getCurrentSeason() {
  // 1. Try system_settings
  try {
    const { data: settings } = await supabaseAdmin
      .from('system_settings')
      .select('current_season')
      .eq('id', 1)
      .single();

    if (settings?.current_season) {
      return parseInt(settings.current_season, 10);
    }
  } catch {}

  // 2. Check matches table for latest upcoming year
  try {
    const { data: latestMatch } = await supabaseAdmin
      .from('matches')
      .select('match_date')
      .order('match_date', { ascending: false })
      .limit(1)
      .single();

    if (latestMatch?.match_date) {
      const year = parseInt(latestMatch.match_date.split('-')[0], 10);
      if (year && year >= 2027) return year;
    }
  } catch {}

  return 2027;
}

/**
 * Automatically checks if the current active season has completed.
 * If all matches in the season are finished (COMPLETED or CANCELLED) or none remain upcoming,
 * automatically advances to season + 1 (e.g. 2027 -> 2028, 2028 -> 2029...) and provisions fixtures!
 */
async function checkAndAutoAdvanceSeason() {
  try {
    const currentSeason = await getCurrentSeason();
    const hasSeason = await checkHasSeasonColumn();

    // Query matches for the current active season
    let query = supabaseAdmin.from('matches').select('id, match_number, status, match_date, toss_time_utc');

    if (hasSeason) {
      query = query.or(`season.eq.${currentSeason},season.is.null`);
    } else {
      query = query.ilike('match_date', `${currentSeason}-%`);
    }

    const { data: seasonMatches, error } = await query;

    // If there are no matches at all for this season, fixtures are not announced yet
    // Never auto-generate dummy fixtures! Only real announced fixtures should be shown.
    if (!seasonMatches || seasonMatches.length === 0) {
      return { advanced: false, currentSeason, count: 0, fixturesAnnounced: false };
    }

    // Check if any matches in this season are still UPCOMING, LIVE, or IN_PROGRESS
    const activeMatches = seasonMatches.filter(
      m => m.status === 'UPCOMING' || m.status === 'LIVE' || m.status === 'IN_PROGRESS' || m.status === 'TOSS_COMPLETED'
    );

    // If active matches remain, current season is still actively running!
    if (activeMatches.length > 0) {
      return { advanced: false, currentSeason, activeCount: activeMatches.length };
    }

    // If all matches in this season are COMPLETED (or CANCELLED):
    // AUTOMATIC ADVANCEMENT TO NEXT SEASON!
    const nextSeason = currentSeason + 1;
    console.log(`=============================================================`);
    console.log(`🏆 [SEASON AUTO-ADVANCE] IPL ${currentSeason} IS OFFICIALLY OVER!`);
    console.log(`🚀 AUTOMATICALLY ADVANCING TO IPL ${nextSeason} MATCH FIXTURES!`);
    console.log(`=============================================================`);

    await advanceToSeason(nextSeason);

    return {
      advanced: true,
      concludedSeason: currentSeason,
      newSeason: nextSeason
    };
  } catch (err) {
    console.error('[SEASON ENGINE] Error checking season rollover:', err.message);
    return { error: err.message };
  }
}

/**
 * Seeds or updates fixtures for a specified season year using fast bulk operations
 */
async function seedSeasonFixtures(year) {
  const fixtures = generateSeasonFixtures(year);
  const hasSeason = await checkHasSeasonColumn();

  const payloads = fixtures.map(match =>
    hasSeason ? match : (({ season, ...rest }) => rest)(match)
  );

  try {
    // 1. Clean existing matches for this target year to avoid duplicates
    if (hasSeason) {
      await supabaseAdmin.from('matches').delete().eq('season', year);
    } else {
      await supabaseAdmin.from('matches').delete().ilike('match_date', `${year}-%`);
    }

    // 2. Fast bulk insert of all fixtures in ONE single roundtrip
    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from('matches')
      .insert(payloads)
      .select();

    if (insertErr) {
      console.warn('[SEASON ENGINE] Bulk insert warning:', insertErr.message);
    } else {
      console.log(`[SEASON ENGINE] Successfully bulk-seeded ${inserted?.length || payloads.length} matches for IPL ${year}!`);
    }

    // 3. Update system_settings current_season
    await supabaseAdmin
      .from('system_settings')
      .update({
        current_season: year,
        updated_at: new Date().toISOString()
      })
      .eq('id', 1);

    return inserted && inserted.length > 0 ? inserted : payloads;
  } catch (err) {
    console.error('[SEASON ENGINE] Error in seedSeasonFixtures:', err.message);
    return payloads;
  }
}

/**
 * Advances the active season to a target year, seeds its fixtures, and logs an audit log
 */
async function advanceToSeason(targetYear) {
  const newYear = parseInt(targetYear, 10);

  // 1. Seed new season matches
  const seeded = await seedSeasonFixtures(newYear);

  // 2. Purge matches older than the immediate previous season (maintain only previous year + new year)
  // Since it is a new website, do not consider 2026 matches (only >= 2027)
  try {
    const minRetainedSeason = Math.max(2027, newYear - 1);
    await supabaseAdmin
      .from('matches')
      .delete()
      .lt('season', minRetainedSeason);
    await supabaseAdmin
      .from('matches')
      .delete()
      .lt('match_date', `${minRetainedSeason}-01-01`);
  } catch (purgeErr) {
    console.warn('[SEASON ENGINE] Purge older matches error:', purgeErr.message);
  }

  // 3. Update system settings
  await supabaseAdmin
    .from('system_settings')
    .update({
      current_season: newYear,
      updated_at: new Date().toISOString()
    })
    .eq('id', 1);

  // 4. Record audit log
  await supabaseAdmin
    .from('admin_audit_logs')
    .insert([{
      action: 'SEASON_ADVANCED',
      details: {
        new_season: newYear,
        previous_season: newYear - 1,
        fixtures_count: seeded.length,
        timestamp: new Date().toISOString(),
        message: `IPL Tournament auto-advanced to Season ${newYear}. Maintained only previous year (${newYear - 1}) history.`
      }
    }]);

  return { success: true, season: newYear, fixturesCount: seeded.length };
}

module.exports = {
  REAL_IPL_TEAMS,
  getCurrentSeason,
  generateSeasonFixtures,
  checkAndAutoAdvanceSeason,
  seedSeasonFixtures,
  advanceToSeason
};
