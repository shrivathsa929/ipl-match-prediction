/**
 * Fully Autonomous Cricket Live Match, Toss & Weather Delay Engine
 * Continuously fetches live match events from the internet (ESPN Cricinfo live score RSS,
 * match JSON endpoints, CricketData.org API, and open cricket feeds).
 *
 * ZERO ADMIN MONITORING REQUIRED:
 * 1. Automatically detects weather / rain delays and rescheduled toss times.
 *    - Updates toss_time_utc and resets user countdown timers.
 *    - Keeps predictions open and re-opens predictions if previously closed.
 *    - Automatically refunds and reverses any premature "MISSED" penalties.
 * 2. Automatically detects when the real-world toss occurs.
 *    - Immediately locks predictions (predictions_enabled = false).
 *    - Transitions match to 'TOSS_COMPLETED'.
 *    - Runs process_missed_predictions to deduct missed penalties.
 * 3. Automatically detects match completion and winner franchise.
 *    - Resolves 2x payouts for standard bets.
 *    - Double balance for Power Card wins, -50% for Power Card losses.
 *    - Marks match 'COMPLETED' and logs audit records.
 */

const { supabaseAdmin } = require('../supabaseClient');

// In-memory delay reasons cache for immediate lookup and fallback if DB column is pending
const memoryDelayReasons = new Map();

function getMemoryDelayReason(matchId) {
  return memoryDelayReasons.get(matchId) || null;
}

function setMemoryDelayReason(matchId, reason) {
  if (reason) {
    memoryDelayReasons.set(matchId, reason);
  } else {
    memoryDelayReasons.delete(matchId);
  }
}

// Telemetry for live online sync
let lastSyncTelemetry = {
  last_checked_at: new Date().toISOString(),
  active: true,
  matches_checked: 0,
  delays_detected: 0,
  tosses_locked: 0,
  winners_resolved: 0,
  sources: ['ESPNcricinfo Live Feed', 'Cricinfo Match Engine JSON', 'CricketData API']
};

function getSyncStatus() {
  return {
    ...lastSyncTelemetry,
    online_sync_active: true,
    server_time: new Date().toISOString()
  };
}

/**
 * Normalizes team name to match franchise names
 */
function normalizeTeamName(rawName, team1, team2) {
  if (!rawName) return null;
  const clean = rawName.toLowerCase();
  const t1Clean = (team1 || '').toLowerCase();
  const t2Clean = (team2 || '').toLowerCase();

  if (clean.includes(t1Clean) || (t1Clean && t1Clean.includes(clean))) return team1;
  if (clean.includes(t2Clean) || (t2Clean && t2Clean.includes(clean))) return team2;

  // Check common franchise acronyms
  if (clean.includes('csk') && (t1Clean.includes('chennai') || t2Clean.includes('chennai'))) {
    return t1Clean.includes('chennai') ? team1 : team2;
  }
  if (clean.includes('mi') && (t1Clean.includes('mumbai') || t2Clean.includes('mumbai'))) {
    return t1Clean.includes('mumbai') ? team1 : team2;
  }
  if (clean.includes('rcb') && (t1Clean.includes('bengaluru') || t2Clean.includes('bengaluru'))) {
    return t1Clean.includes('bengaluru') ? team1 : team2;
  }
  if (clean.includes('kkr') && (t1Clean.includes('kolkata') || t2Clean.includes('kolkata'))) {
    return t1Clean.includes('kolkata') ? team1 : team2;
  }
  if (clean.includes('gt') && (t1Clean.includes('gujarat') || t2Clean.includes('gujarat'))) {
    return t1Clean.includes('gujarat') ? team1 : team2;
  }
  if (clean.includes('rr') && (t1Clean.includes('rajasthan') || t2Clean.includes('rajasthan'))) {
    return t1Clean.includes('rajasthan') ? team1 : team2;
  }
  if (clean.includes('srh') && (t1Clean.includes('hyderabad') || t2Clean.includes('hyderabad'))) {
    return t1Clean.includes('hyderabad') ? team1 : team2;
  }
  if (clean.includes('dc') && (t1Clean.includes('delhi') || t2Clean.includes('delhi'))) {
    return t1Clean.includes('delhi') ? team1 : team2;
  }
  if (clean.includes('lsg') && (t1Clean.includes('lucknow') || t2Clean.includes('lucknow'))) {
    return t1Clean.includes('lucknow') ? team1 : team2;
  }
  if (clean.includes('pbks') && (t1Clean.includes('punjab') || t2Clean.includes('punjab'))) {
    return t1Clean.includes('punjab') ? team1 : team2;
  }

  return null;
}

/**
 * Parses inspection or delayed toss time from live commentary / status text
 * e.g. "Inspection at 19:45 IST", "Inspection at 7:30 PM", "Toss at 20:00"
 */
function parseDelayInspectionTime(text, baseDateStr) {
  if (!text) return null;
  const m = text.match(/(?:inspection|toss|rescheduled)\s+(?:at|to)\s+(\d{1,2})[:.](\d{2})\s*(am|pm|ist)?/i);
  if (m) {
    let hour = parseInt(m[1], 10);
    const minute = parseInt(m[2], 10);
    const ampm = (m[3] || '').toLowerCase();
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    // Assume IST (+05:30)
    const base = baseDateStr ? baseDateStr.split('T')[0] : new Date().toISOString().split('T')[0];
    const pad = (n) => String(n).padStart(2, '0');
    const istIso = `${base}T${pad(hour)}:${pad(minute)}:00+05:30`;
    const target = new Date(istIso);
    if (!isNaN(target.getTime())) return target.toISOString();
  }
  return null;
}

/**
 * Fetches live match information from Cricinfo RSS & Cricinfo match JSON
 */
async function fetchLiveStatusFromCricinfo(team1, team2, team1Short, team2Short) {
  try {
    const res = await fetch('https://static.cricinfo.com/rss/livescores.xml', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) return null;
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];

    const t1 = (team1 || '').toLowerCase();
    const t2 = (team2 || '').toLowerCase();
    const s1 = (team1Short || '').toLowerCase();
    const s2 = (team2Short || '').toLowerCase();

    for (const item of items) {
      const title = ((item.match(/<title>(.*?)<\/title>/) || [])[1] || '');
      const desc = ((item.match(/<description>(.*?)<\/description>/) || [])[1] || '');
      const link = ((item.match(/<link>(.*?)<\/link>/) || [])[1] || '');
      const combined = `${title} ${desc}`.toLowerCase();

      const matchesT1 = (t1 && combined.includes(t1)) || (s1 && combined.includes(s1));
      const matchesT2 = (t2 && combined.includes(t2)) || (s2 && combined.includes(s2));

      if (matchesT1 && matchesT2) {
        // Extract numeric match ID from link (e.g. /match/1544878.html)
        const matchIdMatch = link.match(/\/match\/(\d+)/i) || link.match(/(\d{6,10})/);
        let detailedData = null;

        if (matchIdMatch && matchIdMatch[1]) {
          try {
            const jsonRes = await fetch(`http://www.espncricinfo.com/ci/engine/match/${matchIdMatch[1]}.json`, {
              headers: { 'User-Agent': 'Mozilla/5.0' },
              signal: AbortSignal.timeout(5000)
            });
            if (jsonRes.ok) {
              detailedData = await jsonRes.json();
            }
          } catch {
            // Optional detailed JSON fetch failed, fallback to RSS text
          }
        }

        return {
          source: 'ESPNcricinfo',
          title,
          description: desc,
          link,
          liveStatus: detailedData?.live?.status || '',
          liveBreak: detailedData?.live?.break || '',
          liveNote: detailedData?.match?.live_note || '',
          scheduleNote: detailedData?.match?.schedule_note || '',
          currentSummary: detailedData?.match?.current_summary || '',
          matchStatus: detailedData?.match?.match_status || '',
          fullText: `${title} ${desc} ${detailedData?.live?.status || ''} ${detailedData?.match?.live_note || ''} ${detailedData?.match?.schedule_note || ''} ${detailedData?.match?.current_summary || ''}`
        };
      }
    }
  } catch (err) {
    // Network or parse issue, ignore non-blocking
  }
  return null;
}

/**
 * Fetches match details from CricketData.org API if API key is configured
 */
async function fetchLiveStatusFromCricketData(match) {
  const apiKey = process.env.CRICKET_DATA_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch(`https://api.cricapi.com/v1/matches?apikey=${apiKey}&offset=0`, {
      signal: AbortSignal.timeout(6000)
    });
    const data = await res.json();
    if (data?.status === 'success' && Array.isArray(data.data)) {
      const t1 = match.team1.toLowerCase();
      const t2 = match.team2.toLowerCase();
      const s1 = (match.team1_short || '').toLowerCase();
      const s2 = (match.team2_short || '').toLowerCase();

      for (const item of data.data) {
        const name = (item.name || '').toLowerCase();
        if ((name.includes(t1) || (s1 && name.includes(s1))) && (name.includes(t2) || (s2 && name.includes(s2)))) {
          return {
            source: 'CricketData.org',
            statusText: item.status || '',
            matchStarted: item.matchStarted,
            matchEnded: item.matchEnded,
            fullText: `${item.name || ''} ${item.status || ''}`
          };
        }
      }
    }
  } catch (err) {
    // Ignore non-blocking
  }
  return null;
}

/**
 * Applies automated weather delay to a match:
 * - Updates toss_time_utc and status: 'UPCOMING'
 * - Enables predictions
 * - Reverses any premature 'MISSED' penalty deductions and refunds users!
 */
async function applyWeatherDelay(matchId, delayReasonText, newTossTimeUtc) {
  console.log(`[WEATHER DELAY ENGINE] Auto-delaying match ${matchId}: ${delayReasonText}`);

  setMemoryDelayReason(matchId, delayReasonText);

  const updatePayload = {
    toss_time_utc: newTossTimeUtc,
    match_date: newTossTimeUtc.split('T')[0],
    status: 'UPCOMING',
    predictions_enabled: true,
    updated_at: new Date().toISOString()
  };

  // Attempt update with delay_reason column; fallback if column not yet added to table
  try {
    await supabaseAdmin
      .from('matches')
      .update({ ...updatePayload, delay_reason: delayReasonText })
      .eq('id', matchId);
  } catch {
    await supabaseAdmin
      .from('matches')
      .update(updatePayload)
      .eq('id', matchId);
  }

  // Reverse any premature MISSED prediction penalties for this match!
  const { data: missedPreds } = await supabaseAdmin
    .from('predictions')
    .select('id, user_id, points')
    .eq('match_id', matchId)
    .eq('status', 'MISSED');

  let reversedCount = 0;
  if (missedPreds && missedPreds.length > 0) {
    for (const pred of missedPreds) {
      const refundAmount = pred.points || 50;
      const { data: ub } = await supabaseAdmin
        .from('user_balances')
        .select('balance')
        .eq('user_id', pred.user_id)
        .single();

      if (ub) {
        const newBal = ub.balance + refundAmount;
        await supabaseAdmin.from('user_balances').update({ balance: newBal }).eq('user_id', pred.user_id);
        await supabaseAdmin.from('balance_transactions').insert([{
          user_id: pred.user_id,
          amount: refundAmount,
          balance_before: ub.balance,
          balance_after: newBal,
          transaction_type: 'PENALTY_REFUND',
          match_id: matchId,
          description: `Auto-refunded penalty of ${refundAmount} pts (Toss delayed due to weather / rain)`
        }]);
      }
      await supabaseAdmin.from('predictions').delete().eq('id', pred.id);
      reversedCount++;
    }
    console.log(`[WEATHER DELAY ENGINE] Restored ${reversedCount} user balances after weather delay on match ${matchId}.`);
  }

  // Log automated system audit
  await supabaseAdmin.from('admin_audit_logs').insert([{
    action: 'AUTO_WEATHER_DELAY',
    details: {
      match_id: matchId,
      new_toss_time_utc: newTossTimeUtc,
      delay_reason: delayReasonText,
      reversed_penalties: reversedCount,
      triggered_by: 'Internet Live Weather Engine'
    }
  }]);

  lastSyncTelemetry.delays_detected++;
  return { success: true, reversedCount, newTossTimeUtc };
}

/**
 * Applies automated toss completion lock when real-world toss occurs:
 * - Locks predictions (predictions_enabled = false)
 * - Transitions status to 'TOSS_COMPLETED'
 * - Runs process_missed_predictions to penalize users who missed predicting before the real toss
 */
async function applyTossCompleted(matchId, tossSummary) {
  console.log(`[TOSS LOCK ENGINE] Real toss completed for match ${matchId}: ${tossSummary}`);

  setMemoryDelayReason(matchId, null);

  await supabaseAdmin
    .from('matches')
    .update({
      status: 'TOSS_COMPLETED',
      predictions_enabled: false,
      updated_at: new Date().toISOString()
    })
    .eq('id', matchId);

  // Invoke atomic stored procedure in PostgreSQL to process missed predictions
  const { data: count, error: rpcError } = await supabaseAdmin.rpc('process_missed_predictions', {
    p_match_id: matchId
  });

  if (rpcError) {
    console.warn(`[TOSS LOCK ENGINE] Warning running process_missed_predictions:`, rpcError.message);
  } else {
    console.log(`[TOSS LOCK ENGINE] Match ${matchId} toss locked. Deducted missed points from ${count} user(s).`);
  }

  // Log automated system audit
  await supabaseAdmin.from('admin_audit_logs').insert([{
    action: 'AUTO_TOSS_LOCKED',
    details: {
      match_id: matchId,
      toss_summary: tossSummary,
      missed_users_penalized: count || 0,
      triggered_by: 'Internet Live Toss Detection'
    }
  }]);

  lastSyncTelemetry.tosses_locked++;
  return { success: true, missedPenalized: count || 0 };
}

/**
 * Resolves a match and automatically processes user balance winning credits and loss records
 * Handles both Standard bets (2x payout) and Power Cards (Double balance on win, half deducted on loss)
 */
async function resolveMatchWithWinner(matchId, winnerTeam, summary = 'Resolved outcome') {
  console.log(`[MATCH RESOLUTION] Resolving Match ${matchId} with Winner: ${winnerTeam}`);

  setMemoryDelayReason(matchId, null);

  // 1. Mark match COMPLETED
  await supabaseAdmin
    .from('matches')
    .update({
      status: 'COMPLETED',
      winner_team: winnerTeam,
      predictions_enabled: false,
      updated_at: new Date().toISOString()
    })
    .eq('id', matchId);

  // Fetch match details
  const { data: match } = await supabaseAdmin
    .from('matches')
    .select('*')
    .eq('id', matchId)
    .single();

  const team1Short = match?.team1_short || '';
  const team2Short = match?.team2_short || '';

  // Process all pending predictions
  const { data: predictions } = await supabaseAdmin
    .from('predictions')
    .select('*')
    .eq('match_id', matchId)
    .eq('status', 'PENDING');

  let wonCount = 0;
  let lostCount = 0;
  let cardCount = 0;

  for (const pred of (predictions || [])) {
    const isWinner =
      pred.predicted_team === winnerTeam ||
      (winnerTeam === match?.team1 && pred.predicted_team === team1Short) ||
      (winnerTeam === match?.team2 && pred.predicted_team === team2Short);

    const isCard = pred.is_card === true || pred.points === 0 || pred.predicted_amount === 0;

    // Fetch latest user balance
    const { data: ub } = await supabaseAdmin
      .from('user_balances')
      .select('balance, total_won, total_lost')
      .eq('user_id', pred.user_id)
      .single();

    const currentBal = ub?.balance ?? 0;

    if (isCard) {
      cardCount++;
      if (isWinner) {
        // Balance doubles! (Balance x 2)
        const payout = currentBal > 0 ? currentBal : 100;
        const newBal = currentBal + payout;

        await supabaseAdmin
          .from('predictions')
          .update({
            status: 'WON',
            points: payout,
            payout_amount: payout,
            updated_at: new Date().toISOString()
          })
          .eq('id', pred.id);

        await supabaseAdmin
          .from('user_balances')
          .update({
            balance: newBal,
            total_won: (ub?.total_won || 0) + payout,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', pred.user_id);

        await supabaseAdmin
          .from('balance_transactions')
          .insert([{
            user_id: pred.user_id,
            amount: payout,
            balance_before: currentBal,
            balance_after: newBal,
            transaction_type: 'POWER_CARD_WIN',
            match_id: matchId,
            description: `🃏 POWER CARD WIN on ${winnerTeam}! Balance doubled from ${currentBal} to ${newBal} pts (+${payout} pts)`
          }]);

        wonCount++;
      } else {
        // Half balance is deducted (-50%)
        const deduction = Math.floor(currentBal / 2);
        const newBal = currentBal - deduction;

        await supabaseAdmin
          .from('predictions')
          .update({
            status: 'LOST',
            payout_amount: 0,
            updated_at: new Date().toISOString()
          })
          .eq('id', pred.id);

        await supabaseAdmin
          .from('user_balances')
          .update({
            balance: newBal,
            total_lost: (ub?.total_lost || 0) + deduction,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', pred.user_id);

        await supabaseAdmin
          .from('balance_transactions')
          .insert([{
            user_id: pred.user_id,
            amount: -deduction,
            balance_before: currentBal,
            balance_after: newBal,
            transaction_type: 'POWER_CARD_LOSS',
            match_id: matchId,
            description: `🃏 POWER CARD LOSS on ${pred.predicted_team}! Half balance deducted (-${deduction} pts, new balance: ${newBal} pts)`
          }]);

        lostCount++;
      }
    } else {
      // Standard prediction: 2x payout (stake x 2)
      const stake = pred.points || pred.predicted_amount || 0;

      if (isWinner) {
        const payout = stake * 2;
        const newBal = currentBal + payout;

        await supabaseAdmin
          .from('predictions')
          .update({
            status: 'WON',
            payout_amount: payout,
            updated_at: new Date().toISOString()
          })
          .eq('id', pred.id);

        await supabaseAdmin
          .from('user_balances')
          .update({
            balance: newBal,
            total_won: (ub?.total_won || 0) + payout,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', pred.user_id);

        await supabaseAdmin
          .from('balance_transactions')
          .insert([{
            user_id: pred.user_id,
            amount: payout,
            balance_before: currentBal,
            balance_after: newBal,
            transaction_type: 'PREDICTION_WIN',
            match_id: matchId,
            description: `Won prediction on ${winnerTeam} (+${payout} pts credited)`
          }]);

        wonCount++;
      } else {
        await supabaseAdmin
          .from('predictions')
          .update({
            status: 'LOST',
            payout_amount: 0,
            updated_at: new Date().toISOString()
          })
          .eq('id', pred.id);

        await supabaseAdmin
          .from('user_balances')
          .update({
            total_lost: (ub?.total_lost || 0) + stake,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', pred.user_id);

        lostCount++;
      }
    }
  }

  // System Audit Log
  await supabaseAdmin
    .from('admin_audit_logs')
    .insert([{
      action: 'RESOLVE_MATCH',
      details: {
        match_id: matchId,
        winner: winnerTeam,
        summary,
        total_predictions: (predictions || []).length,
        won_count: wonCount,
        lost_count: lostCount,
        cards_resolved: cardCount,
        resolved_by: 'Internet Auto Result Engine'
      }
    }]);

  lastSyncTelemetry.winners_resolved++;
  console.log(`[MATCH RESOLUTION] Match ${matchId} completed: ${wonCount} won, ${lostCount} lost (${cardCount} Power Cards resolved).`);
  return {
    success: true,
    matchId,
    winner: winnerTeam,
    wonCount,
    lostCount,
    cardCount
  };
}

/**
 * Checks external internet sources for a match outcome
 */
async function fetchWinnerFromInternet(match) {
  const cricinfo = await fetchLiveStatusFromCricinfo(match.team1, match.team2, match.team1_short, match.team2_short);
  if (cricinfo && cricinfo.fullText) {
    const text = cricinfo.fullText;
    if (text.includes('won by') || text.includes('beat')) {
      const detectedWinner = normalizeTeamName(text, match.team1, match.team2);
      if (detectedWinner) {
        return {
          completed: true,
          winner: detectedWinner,
          summary: cricinfo.liveStatus || cricinfo.description,
          source: 'ESPNcricinfo'
        };
      }
    }
  }

  const cricData = await fetchLiveStatusFromCricketData(match);
  if (cricData && cricData.matchEnded && cricData.statusText) {
    const detectedWinner = normalizeTeamName(cricData.statusText, match.team1, match.team2);
    if (detectedWinner) {
      return {
        completed: true,
        winner: detectedWinner,
        summary: cricData.statusText,
        source: 'CricketData.org'
      };
    }
  }

  return { completed: false, winner: null };
}

/**
 * Fully Autonomous Internet Match Synchronization Engine
 * Runs every 30 seconds:
 * 1. Scans active matches for weather delays: pushes toss time, keeps predictions open, refunds premature missed penalties.
 * 2. Scans for real toss completion: locks predictions immediately, runs missed penalty deduction.
 * 3. Scans for match conclusion: settles winners, credits 2x, processes power cards.
 */
async function autoSyncLiveMatchStatusFromInternet() {
  lastSyncTelemetry.last_checked_at = new Date().toISOString();

  const weatherDelayRegex = /(toss\s+delayed|delayed\s+by\s+rain|delay\s+due\s+to\s+rain|wet\s+outfield|rain\s+delay|inspection\s+at\s+[\d:]+|toss\s+postponed|bad\s+weather|covers\s+on)/i;
  const tossCompletedRegex = /(won\s+the\s+toss\s+and\s+elected\s+to|won\s+the\s+toss\s+and\s+chose\s+to|elected\s+to\s+(bat|bowl|field)|toss:\s*[a-z0-9\s]+elected|toss\s+won\s+by)/i;
  const matchCompletedRegex = /(won\s+by\s+\d+\s+(wickets|runs|wkt|run)|beat\s+[a-z\s]+\s+by|match\s+over|match\s+ended)/i;

  let delaysHandled = 0;
  let tossesHandled = 0;
  let matchesResolved = 0;

  try {
    const { data: activeMatches } = await supabaseAdmin
      .from('matches')
      .select('*')
      .in('status', ['UPCOMING', 'TOSS_COMPLETED', 'LIVE', 'IN_PROGRESS'])
      .order('toss_time_utc', { ascending: true });

    if (!activeMatches || activeMatches.length === 0) {
      lastSyncTelemetry.matches_checked = 0;
      return { success: true, checked: 0 };
    }

    lastSyncTelemetry.matches_checked = activeMatches.length;
    const now = new Date();

    for (const match of activeMatches) {
      // 1. Fetch live internet data from ESPN Cricinfo and open feeds
      const cricinfo = await fetchLiveStatusFromCricinfo(
        match.team1,
        match.team2,
        match.team1_short,
        match.team2_short
      );
      const cricData = await fetchLiveStatusFromCricketData(match);

      const liveText = [
        cricinfo?.fullText || '',
        cricData?.fullText || ''
      ].join(' ').trim();

      if (!liveText) {
        // No live internet commentary found right now for this match
        continue;
      }

      // =========================================================================
      // CHECK 1: MATCH COMPLETED WITH WINNER OUTCOME
      // =========================================================================
      if (matchCompletedRegex.test(liveText) || cricData?.matchEnded) {
        const winner = normalizeTeamName(liveText, match.team1, match.team2);
        if (winner && match.status !== 'COMPLETED') {
          console.log(`[AUTONOMOUS SYNC] Winner detected online for ${match.team1} vs ${match.team2}: ${winner}`);
          await resolveMatchWithWinner(match.id, winner, `Online Auto-Result: ${cricinfo?.liveStatus || cricData?.statusText || 'Match completed'}`);
          matchesResolved++;
          continue;
        }
      }

      // =========================================================================
      // CHECK 2: WEATHER / RAIN DELAY ON TOSS
      // =========================================================================
      if (weatherDelayRegex.test(liveText)) {
        const delayMatch = liveText.match(weatherDelayRegex);
        const snippet = delayMatch ? delayMatch[0] : 'Weather delay';
        const delayReason = `Toss delayed due to weather / rain (${snippet})`;

        const currentToss = new Date(match.toss_time_utc);
        const inspectionTime = parseDelayInspectionTime(liveText, match.match_date || match.toss_time_utc);

        let newTossTime;
        if (inspectionTime && new Date(inspectionTime) > now) {
          newTossTime = inspectionTime;
        } else {
          // If current toss time is within 15 mins or already past, advance by 25 mins from now
          const diffMins = (currentToss.getTime() - now.getTime()) / 60000;
          if (diffMins < 10) {
            newTossTime = new Date(now.getTime() + 25 * 60 * 1000).toISOString();
          } else {
            newTossTime = match.toss_time_utc;
          }
        }

        // Apply delay: re-opens predictions, updates toss_time_utc, restores premature missed penalties
        if (newTossTime !== match.toss_time_utc || match.status !== 'UPCOMING' || !match.predictions_enabled) {
          await applyWeatherDelay(match.id, delayReason, newTossTime);
          delaysHandled++;
        }
        continue;
      }

      // =========================================================================
      // CHECK 3: REAL-WORLD TOSS OCCURRED ONLINE
      // =========================================================================
      if (tossCompletedRegex.test(liveText)) {
        if (match.status === 'UPCOMING') {
          const tossMatch = liveText.match(tossCompletedRegex);
          const snippet = tossMatch ? tossMatch[0] : 'Toss completed';
          await applyTossCompleted(match.id, `Real toss conducted: ${snippet}`);
          tossesHandled++;
          continue;
        }
      }
    }
  } catch (err) {
    console.error('[AUTONOMOUS SYNC] Error during online match sync:', err.message);
  }

  return {
    success: true,
    checked: lastSyncTelemetry.matches_checked,
    delaysHandled,
    tossesHandled,
    matchesResolved
  };
}

/**
 * Backward compatibility wrapper for existing cron calls
 */
async function autoCheckAndResolveFromInternet() {
  const result = await autoSyncLiveMatchStatusFromInternet();
  return { resolved: result.matchesResolved || 0 };
}

module.exports = {
  fetchWinnerFromInternet,
  resolveMatchWithWinner,
  autoCheckAndResolveFromInternet,
  autoSyncLiveMatchStatusFromInternet,
  normalizeTeamName,
  getMemoryDelayReason,
  setMemoryDelayReason,
  getSyncStatus
};
